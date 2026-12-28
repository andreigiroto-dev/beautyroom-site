import { json } from '@sveltejs/kit';
import { Binary, ObjectId } from 'mongodb';
import { sanitizeText } from '$lib/security';
import { getAuthenticatedAdmin } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // 8 MB por imagem HD

function parseSlotIndex(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 9 ? n : null;
}

function detectImageContentType(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF .... WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export const GET: RequestHandler = async ({ params, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return new Response('Unauthorized', { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const slotIndex = parseSlotIndex(params.slot);
    if (!ObjectId.isValid(params.id) || slotIndex === null) {
      return new Response('Bad Request', { status: 400 });
    }

    const { photos } = await getCollections();
    const doc = await photos.findOne({ recordId: new ObjectId(params.id), slotIndex });
    if (!doc || !doc.data) {
      return new Response('Not Found', { status: 404 });
    }

    const rawBytes = doc.data.buffer ? Buffer.from(doc.data.buffer) : Buffer.alloc(0);
    return new Response(new Uint8Array(rawBytes), {
      status: 200,
      headers: {
        'Content-Type': doc.contentType || 'image/jpeg',
        'Content-Length': String(rawBytes.length),
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch {
    return new Response('Internal Server Error', { status: 500 });
  }
};

export const PUT: RequestHandler = async ({ params, request, cookies, locals, getClientAddress }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const slotIndex = parseSlotIndex(params.slot);
    if (!ObjectId.isValid(params.id) || slotIndex === null) {
      return json({ error: 'Parâmetros de foto inválidos (slots permitidos: 1 a 10).' }, { status: 400 });
    }

    const oid = new ObjectId(params.id);
    const { records, photos } = await getCollections();
    const recExists = await records.findOne({ _id: oid }, { projection: { _id: 1 } });
    if (!recExists) {
      return json({ error: 'Cadastro de cliente não encontrado.' }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const caption = sanitizeText(formData.get('caption'), 140);

    if (!(file instanceof File) || file.size === 0) {
      return json({ error: 'Envie um arquivo de imagem válido.' }, { status: 400 });
    }

    if (file.size > MAX_PHOTO_BYTES) {
      registrarLog(
        'warn',
        'Upload de foto rejeitado por exceder limite de tamanho',
        {
          categoria: 'seguranca',
          evento: 'upload_foto_rejeitado',
          motivo: 'tamanho_excedido',
          'user.name': admin.username,
          'client.address': getClientAddress()
        },
        { sentryTraceId: locals.sentryTraceId }
      );
      return json(
        { error: 'A imagem excede o limite de 8 MB. Tente uma foto menor.' },
        { status: 413 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const detectedType = detectImageContentType(buf);
    if (!detectedType) {
      registrarLog(
        'warn',
        'Upload de foto rejeitado por formato inválido (magic bytes)',
        {
          categoria: 'seguranca',
          evento: 'upload_foto_rejeitado',
          motivo: 'formato_invalido',
          'user.name': admin.username,
          'client.address': getClientAddress()
        },
        { sentryTraceId: locals.sentryTraceId }
      );
      return json(
        { error: 'Formato não suportado. Envie imagens JPG, PNG ou WebP.' },
        { status: 415 }
      );
    }

    const now = new Date();
    await photos.updateOne(
      { recordId: oid, slotIndex },
      {
        $set: {
          contentType: detectedType,
          data: new Binary(buf),
          sizeBytes: buf.length,
          caption,
          updatedAt: now
        },
        $setOnInsert: {
          recordId: oid,
          slotIndex,
          createdAt: now
        }
      },
      { upsert: true }
    );

    registrarLog(
      'info',
      `Auditoria: foto ${slotIndex + 1}/10 salva na anamnese por ${admin.username}`,
      {
        categoria: 'auditoria',
        acao: 'clientes.upload_foto',
        ator: admin.username,
        alvo: `${params.id}:slot_${slotIndex}`,
        detalhes: JSON.stringify({ contentType: detectedType, sizeBytes: buf.length })
      },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({
      photo: {
        slotIndex,
        contentType: detectedType,
        sizeBytes: buf.length,
        caption,
        updatedAt: now.toISOString(),
        url: `/api/admin/records/${params.id}/photos/${slotIndex}?v=${now.getTime()}`
      }
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível salvar a foto.' }, { status: 500 });
  }
};

export const PATCH: RequestHandler = async ({ params, request, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const slotIndex = parseSlotIndex(params.slot);
    if (!ObjectId.isValid(params.id) || slotIndex === null) {
      return json({ error: 'Parâmetros inválidos.' }, { status: 400 });
    }

    const body = await request.json();
    const caption = sanitizeText(body?.caption, 140);
    const { photos } = await getCollections();
    const res = await photos.updateOne(
      { recordId: new ObjectId(params.id), slotIndex },
      { $set: { caption, updatedAt: new Date() } }
    );
    if (res.matchedCount === 0) {
      return json({ error: 'Foto não encontrada.' }, { status: 404 });
    }
    return json({ ok: true, caption });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível atualizar a legenda.' }, { status: 500 });
  }
};

export const DELETE: RequestHandler = async ({ params, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const slotIndex = parseSlotIndex(params.slot);
    if (!ObjectId.isValid(params.id) || slotIndex === null) {
      return json({ error: 'Parâmetros inválidos.' }, { status: 400 });
    }

    const { photos } = await getCollections();
    await photos.deleteOne({ recordId: new ObjectId(params.id), slotIndex });

    registrarLog(
      'info',
      `Auditoria: foto ${slotIndex + 1}/10 removida da anamnese por ${admin.username}`,
      {
        categoria: 'auditoria',
        acao: 'clientes.excluir_foto',
        ator: admin.username,
        alvo: `${params.id}:slot_${slotIndex}`,
        detalhes: '{}'
      },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({ ok: true });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível excluir a foto.' }, { status: 500 });
  }
};
