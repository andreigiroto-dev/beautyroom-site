import { json } from '@sveltejs/kit';
import { ObjectId } from 'mongodb';
import { SERVICES } from '$lib/config';
import { sanitizeText } from '$lib/security';
import { getAuthenticatedAdmin, serializeClient } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const body = await request.json();
    const rawUserId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    if (!ObjectId.isValid(rawUserId)) {
      return json({ error: 'Cliente inválido.' }, { status: 400 });
    }

    const delta = Number(body?.delta ?? 1);
    if (!Number.isInteger(delta) || delta === 0 || delta < -10 || delta > 10) {
      return json({ error: 'Quantidade de pontos inválida (permitido entre -10 e +10).' }, { status: 400 });
    }

    const rawServiceId = typeof body?.serviceId === 'string' ? body.serviceId.trim() : '';
    const knownService =
      rawServiceId && Object.prototype.hasOwnProperty.call(SERVICES, rawServiceId)
        ? SERVICES[rawServiceId]
        : null;

    const customServiceName = sanitizeText(body?.serviceName, 120);
    const serviceName =
      knownService?.name ||
      customServiceName ||
      (delta > 0 ? 'Procedimento concluído no estúdio' : 'Ajuste manual de pontos');
    const note = sanitizeText(body?.note, 180);

    const userId = new ObjectId(rawUserId);
    const { users, ledger } = await getCollections();
    const now = new Date();

    const filter: Record<string, unknown> = { _id: userId };
    if (delta < 0) {
      filter.pointsBalance = { $gte: Math.abs(delta) };
    }

    const incFields: Record<string, number> = { pointsBalance: delta };
    if (delta > 0) {
      incFields.lifetimePoints = delta;
    }

    const updatedUser = await users.findOneAndUpdate(
      filter,
      {
        $inc: incFields,
        $set: { updatedAt: now }
      },
      { returnDocument: 'after' }
    );

    if (!updatedUser) {
      return json(
        {
          error:
            delta < 0
              ? 'Saldo insuficiente para remover esta quantidade de pontos.'
              : 'Cliente não encontrada.'
        },
        { status: 400 }
      );
    }

    const ledgerEntry = {
      userId,
      type: delta > 0 ? ('earn' as const) : ('adjust' as const),
      delta,
      balanceAfter: updatedUser.pointsBalance,
      serviceId: knownService?.id || null,
      serviceName,
      note,
      createdAt: now,
      createdBy: admin.username
    };
    const insertRes = await ledger.insertOne(ledgerEntry);

    return json({
      client: serializeClient(updatedUser),
      entry: {
        id: String(insertRes.insertedId),
        ...ledgerEntry,
        userId: String(userId),
        createdAt: now.toISOString()
      }
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível atualizar os pontos.' }, { status: 500 });
  }
};
