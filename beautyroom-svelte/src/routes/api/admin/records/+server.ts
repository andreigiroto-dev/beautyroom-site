import { json } from '@sveltejs/kit';
import {
  hasAnamnesisContent,
  sanitizeAnamnesis
} from '$lib/anamnesis';
import { SERVICES } from '$lib/config';
import {
  isValidIsoDate,
  isValidPhoneBR,
  resolveValidServiceIds,
  sanitizeText
} from '$lib/security';
import { formatPhoneBR, getAuthenticatedAdmin, normalizePhoneBR } from '$lib/server/auth';
import {
  DatabaseUnavailableError,
  getCollections,
  type ClientRecordDoc
} from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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

function serializeRecord(
  doc: ClientRecordDoc,
  loyaltyMap?: Map<string, { pointsBalance: number; rewardsRedeemed: number }>
) {
  const loyalty = loyaltyMap?.get(doc.phone) || null;
  const anamnesis = sanitizeAnamnesis(doc.anamnesis);
  return {
    id: String(doc._id),
    name: doc.name,
    phone: doc.phone,
    phoneFormatted: formatPhoneBR(doc.phone),
    birthDate: doc.birthDate || '',
    birthMonth: doc.birthMonth ?? null,
    services: Array.isArray(doc.services) ? doc.services : [],
    serviceNames: (Array.isArray(doc.services) ? doc.services : [])
      .map((id) => SERVICES[id]?.name)
      .filter(Boolean),
    notes: doc.notes || '',
    anamnesis,
    hasAnamnesis: hasAnamnesisContent(anamnesis),
    loyaltyPoints: loyalty ? loyalty.pointsBalance : null,
    loyaltyRedeemed: loyalty ? loyalty.rewardsRedeemed : null,
    createdAt: doc.createdAt?.toISOString?.() || null,
    updatedAt: doc.updatedAt?.toISOString?.() || null
  };
}

export const GET: RequestHandler = async ({ url, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const q = sanitizeText(url.searchParams.get('q') || '', 80);
    const serviceFilter = sanitizeText(url.searchParams.get('service') || '', 60);
    const birthMonthParam = url.searchParams.get('birthMonth') || '';
    const birthMonthNum = birthMonthParam ? Number(birthMonthParam) : null;

    const { records, users } = await getCollections();
    const filter: Record<string, unknown> = {};

    if (q) {
      const escaped = escapeRegex(q);
      const digitsOnly = q.replace(/\D/g, '');
      const orClauses: Record<string, unknown>[] = [
        { name: { $regex: escaped, $options: 'i' } },
        { notes: { $regex: escaped, $options: 'i' } }
      ];
      if (digitsOnly.length >= 3) {
        orClauses.push({ phone: { $regex: escapeRegex(digitsOnly) } });
      }
      filter.$or = orClauses;
    }

    if (serviceFilter && Object.prototype.hasOwnProperty.call(SERVICES, serviceFilter)) {
      filter.services = serviceFilter;
    }

    if (
      birthMonthNum !== null &&
      Number.isInteger(birthMonthNum) &&
      birthMonthNum >= 1 &&
      birthMonthNum <= 12
    ) {
      filter.birthMonth = birthMonthNum;
    }

    const currentMonth = new Date().getMonth() + 1;
    const [docs, totalRecords, birthdaysThisMonth] = await Promise.all([
      records.find(filter).sort({ updatedAt: -1, createdAt: -1 }).limit(300).toArray(),
      records.countDocuments({}),
      records.countDocuments({ birthMonth: currentMonth })
    ]);

    const phones = docs.map((d) => d.phone).filter(Boolean);
    const loyaltyMap = new Map<string, { pointsBalance: number; rewardsRedeemed: number }>();
    if (phones.length > 0) {
      const loyaltyUsers = await users
        .find({ phone: { $in: phones } }, { projection: { phone: 1, pointsBalance: 1, rewardsRedeemed: 1 } })
        .toArray();
      for (const u of loyaltyUsers) {
        loyaltyMap.set(u.phone, {
          pointsBalance: u.pointsBalance ?? 0,
          rewardsRedeemed: u.rewardsRedeemed ?? 0
        });
      }
    }

    return json({
      stats: {
        totalRecords,
        birthdaysThisMonth,
        filteredCount: docs.length,
        currentMonth
      },
      records: docs.map((d) => serializeRecord(d, loyaltyMap))
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Erro ao carregar cadastros de clientes.' }, { status: 500 });
  }
};

export const POST: RequestHandler = async ({ request, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const body = await request.json();
    const name = sanitizeText(body?.name, 80);
    const phone = normalizePhoneBR(body?.phone);
    const birth = parseBirthDate(body?.birthDate);
    const services = resolveValidServiceIds(body?.services);
    const notes = sanitizeMultiline(body?.notes, 1000);
    const anamnesis = sanitizeAnamnesis(body?.anamnesis);

    if (name.length < 2) {
      return json({ error: 'Informe o nome da cliente (mínimo 2 caracteres).' }, { status: 400 });
    }
    if (!isValidPhoneBR(phone)) {
      return json({ error: 'Informe um telefone/WhatsApp válido com DDD.' }, { status: 400 });
    }
    if (!birth.valid) {
      return json({ error: 'Data de nascimento inválida.' }, { status: 400 });
    }

    const { records } = await getCollections();
    const existing = await records.findOne({ phone });
    if (existing) {
      return json(
        { error: `Já existe um cadastro com este telefone (${existing.name}). Use a opção Editar na lista.` },
        { status: 409 }
      );
    }

    const now = new Date();
    const newDoc: ClientRecordDoc = {
      name,
      phone,
      birthDate: birth.birthDate,
      birthMonth: birth.birthMonth,
      services,
      notes,
      anamnesis,
      createdAt: now,
      updatedAt: now
    };

    const insertRes = await records.insertOne(newDoc);
    registrarLog(
      'info',
      `Auditoria: novo cadastro de cliente criado por ${admin.username}`,
      {
        categoria: 'auditoria',
        acao: 'clientes.criar_ficha',
        ator: admin.username,
        alvo: String(insertRes.insertedId),
        detalhes: JSON.stringify({
          servicosCount: services.length,
          possuiNascimento: Boolean(birth.birthDate),
          possuiAnamnese: hasAnamnesisContent(anamnesis)
        })
      },
      { sentryTraceId: locals.sentryTraceId }
    );
    return json(
      { record: serializeRecord({ ...newDoc, _id: insertRes.insertedId }) },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return json({ error: 'Já existe um cadastro com este telefone.' }, { status: 409 });
    }
    return json({ error: 'Não foi possível salvar o cadastro da cliente.' }, { status: 500 });
  }
};
