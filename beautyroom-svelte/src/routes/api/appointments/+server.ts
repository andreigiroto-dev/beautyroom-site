import { json } from '@sveltejs/kit';
import { SERVICES } from '$lib/config';
import {
  isValidEmail,
  isValidIsoDate,
  isValidPhoneBR,
  isValidTimeSlot,
  resolveValidServiceIds,
  sanitizeText
} from '$lib/security';
import {
  checkRateLimit,
  getAuthenticatedClient,
  normalizePhoneBR
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`appointments:${ip}`, 10, 60 * 1000)) {
    return json({ error: 'Muitas tentativas. Aguarde um instante.' }, { status: 429 });
  }

  try {
    const body = await request.json();
    const date = typeof body?.date === 'string' ? body.date.trim() : '';
    const time = typeof body?.time === 'string' ? body.time.trim() : '';
    const validIds = resolveValidServiceIds(body?.serviceIds);
    const clientName = sanitizeText(body?.clientName, 80);
    const clientPhone = normalizePhoneBR(body?.clientPhone);
    const clientEmail = sanitizeText(body?.clientEmail, 100).toLowerCase();
    const notes = sanitizeText(body?.notes, 200);
    const paymentMethod = body?.paymentMethod === 'card' ? 'card' : 'pix';
    const paymentStatus = body?.paymentStatus === 'confirmed' ? 'confirmed' : 'pending_pix';

    if (!isValidIsoDate(date) || !isValidTimeSlot(time)) {
      return json({ error: 'Data ou horário inválido.' }, { status: 400 });
    }
    if (validIds.length === 0) {
      return json({ error: 'Nenhum procedimento válido selecionado.' }, { status: 400 });
    }
    if (clientName.length < 2 || !isValidPhoneBR(clientPhone)) {
      return json({ error: 'Dados da cliente incompletos.' }, { status: 400 });
    }

    const selected = validIds.map((id) => SERVICES[id]);
    const durationMinutes = selected.reduce((acc, s) => acc + s.durationMinutes, 0);
    const priceTotal = Number(selected.reduce((acc, s) => acc + s.price, 0).toFixed(2));
    const sinalValue = Number(selected.reduce((acc, s) => acc + s.sinal, 0).toFixed(2));
    const balanceValue = Number((priceTotal - sinalValue).toFixed(2));
    const serviceNames = selected.map((s) => s.name);

    // Horário de Brasília (-03:00) para separação precisa de futuros vs histórico
    const startAt = new Date(`${date}T${time}:00-03:00`);
    if (Number.isNaN(startAt.getTime())) {
      return json({ error: 'Data/horário inválido.' }, { status: 400 });
    }

    const { appointments, users } = await getCollections();
    const loggedUser = await getAuthenticatedClient(cookies).catch(() => null);
    let linkedUserId = loggedUser?._id ?? null;

    if (!linkedUserId) {
      const userByPhone = await users.findOne(
        { phone: clientPhone },
        { projection: { _id: 1 } }
      );
      linkedUserId = userByPhone?._id ?? null;
    }

    const now = new Date();
    const cleanEmail = isValidEmail(clientEmail) ? clientEmail : '';

    await appointments.updateOne(
      { clientPhone, date, time },
      {
        $set: {
          userId: linkedUserId,
          clientName,
          clientEmail: cleanEmail,
          startAt,
          durationMinutes,
          serviceIds: validIds,
          serviceNames,
          priceTotal,
          sinalValue,
          balanceValue,
          paymentMethod,
          paymentStatus,
          notes,
          updatedAt: now
        },
        $setOnInsert: {
          createdAt: now
        }
      },
      { upsert: true }
    );

    registrarLog(
      'info',
      `Agendamento registrado (${date} ${time} · ${validIds.length} serviço(s) · ${paymentMethod})`,
      {
        categoria: 'agendamento',
        evento: 'agendamento_salvo',
        data: date,
        horario: time,
        metodo_pagamento: paymentMethod,
        qtd_servicos: validIds.length
      },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({ ok: true }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ ok: false, skipped: true }, { status: 200 });
    }
    return json({ error: 'Não foi possível registrar o agendamento.' }, { status: 500 });
  }
};
