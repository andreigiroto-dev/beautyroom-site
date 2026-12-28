import { json } from '@sveltejs/kit';
import { ObjectId } from 'mongodb';
import { hasAnamnesisContent, sanitizeAnamnesis } from '$lib/anamnesis';
import { SERVICES } from '$lib/config';
import {
  isValidIsoDate,
  isValidPhoneBR,
  resolveValidServiceIds,
  sanitizeText
} from '$lib/security';
import { formatPhoneBR, getAuthenticatedAdmin, normalizePhoneBR } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

function parseBirthDate(raw: unknown): { birthDate: string; birthMonth: number | null; valid: boolean } {
  if (!raw || typeof raw !== 'string' || !raw.trim()) {
    return { birthDate: '', birthMonth: null, valid: true };
  }
  const trimmed = raw.trim();
  if (!isValidIsoDate(trimmed)) {
    return { birthDate: '', birthMonth: null, valid: false };
  }
  const [yStr, mStr, dStr] = trimmed.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(y, m - 1, d);
  if (
    y < 1920 ||
    y > new Date().getFullYear() ||
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return { birthDate: '', birthMonth: null, valid: false };
  }
  return { birthDate: trimmed, birthMonth: m, valid: true };
}

function sanitizeMultiline(input: unknown, maxLength = 1000): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

export const PUT: RequestHandler = async ({ params, request, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    if (!ObjectId.isValid(params.id)) {
      return json({ error: 'ID de cadastro inválido.' }, { status: 400 });
    }

    const body = await request.json();
    const name = sanitizeText(body?.name, 80);
    const phone = normalizePhoneBR(body?.phone);
    const birth = parseBirthDate(body?.birthDate);
    const services = resolveValidServiceIds(body?.services);
    const notes = sanitizeMultiline(body?.notes, 1000);
    const hasAnamnesisPayload = body && typeof body === 'object' && 'anamnesis' in body;
    const sanitizedAnamnesis = hasAnamnesisPayload ? sanitizeAnamnesis(body.anamnesis) : undefined;

    if (name.length < 2) {
      return json({ error: 'Informe o nome da cliente (mínimo 2 caracteres).' }, { status: 400 });
    }
    if (!isValidPhoneBR(phone)) {
      return json({ error: 'Informe um telefone/WhatsApp válido com DDD.' }, { status: 400 });
    }
    if (!birth.valid) {
      return json({ error: 'Data de nascimento inválida.' }, { status: 400 });
    }

    const oid = new ObjectId(params.id);
    const { records } = await getCollections();

    const phoneConflict = await records.findOne({ phone, _id: { $ne: oid } });
    if (phoneConflict) {
      return json(
        { error: `Este telefone já pertence a outro cadastro (${phoneConflict.name}).` },
        { status: 409 }
      );
    }

    const updateFields: Record<string, unknown> = {
      name,
      phone,
      birthDate: birth.birthDate,
      birthMonth: birth.birthMonth,
      services,
      notes,
      updatedAt: new Date()
    };
    if (sanitizedAnamnesis !== undefined) {
      updateFields.anamnesis = sanitizedAnamnesis;
    }

    const updated = await records.findOneAndUpdate(
      { _id: oid },
      {
        $set: updateFields
      },
      { returnDocument: 'after' }
    );

    if (!updated) {
      return json({ error: 'Cadastro não encontrado.' }, { status: 404 });
    }
    const finalAnamnesis = sanitizeAnamnesis(updated.anamnesis);
    registrarLog(
      'info',
      `Auditoria: ficha de cliente atualizada por ${admin.username}`,
      {
        categoria: 'auditoria',
        acao: 'clientes.editar_ficha',
        ator: admin.username,
        alvo: String(updated._id),
        detalhes: JSON.stringify({
          servicosCount: services.length,
          possuiAnamnese: hasAnamnesisContent(finalAnamnesis)
        })
      },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({
      record: {
        id: String(updated._id),
        name: updated.name,
        phone: updated.phone,
        phoneFormatted: formatPhoneBR(updated.phone),
        birthDate: updated.birthDate || '',
        birthMonth: updated.birthMonth ?? null,
        services: updated.services || [],
        serviceNames: (updated.services || []).map((id) => SERVICES[id]?.name).filter(Boolean),
        notes: updated.notes || '',
        anamnesis: finalAnamnesis,
        hasAnamnesis: hasAnamnesisContent(finalAnamnesis),
        createdAt: updated.createdAt?.toISOString?.() || null,
        updatedAt: updated.updatedAt?.toISOString?.() || null
      }
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível atualizar o cadastro.' }, { status: 500 });
  }
};

export const DELETE: RequestHandler = async ({ params, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    if (!ObjectId.isValid(params.id)) {
      return json({ error: 'ID de cadastro inválido.' }, { status: 400 });
    }

    const oid = new ObjectId(params.id);
    const { records, photos } = await getCollections();
    const res = await records.deleteOne({ _id: oid });
    if (res.deletedCount === 0) {
      return json({ error: 'Cadastro não encontrado.' }, { status: 404 });
    }
    await photos.deleteMany({ recordId: oid });
    registrarLog(
      'info',
      `Auditoria: ficha de cliente excluída por ${admin.username}`,
      {
        categoria: 'auditoria',
        acao: 'clientes.excluir_ficha',
        ator: admin.username,
        alvo: params.id,
        detalhes: '{}'
      },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({ ok: true });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível excluir o cadastro.' }, { status: 500 });
  }
};
