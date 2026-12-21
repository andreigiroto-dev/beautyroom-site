import { json } from '@sveltejs/kit';
import { ObjectId } from 'mongodb';
import { SERVICES } from '$lib/config';
import {
  getModalityUserFields,
  LOYALTY_MODALITY_META,
  parseLoyaltyModality
} from '$lib/loyalty';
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
    const rawRecordId = typeof body?.recordId === 'string' ? body.recordId.trim() : '';
    const modality = parseLoyaltyModality(body?.modality);
    const modalityMeta = LOYALTY_MODALITY_META[modality];
    const modalityFields = getModalityUserFields(modality);

    const delta = Number(body?.delta ?? 1);
    if (!Number.isInteger(delta) || delta === 0 || delta < -20 || delta > 20) {
      return json(
        { error: 'Quantidade de pontos inválida (permitido número inteiro entre -20 e +20).' },
        { status: 400 }
      );
    }

    const rawServiceId = typeof body?.serviceId === 'string' ? body.serviceId.trim() : '';
    const knownService =
      modality === 'attendance' &&
      rawServiceId &&
      Object.prototype.hasOwnProperty.call(SERVICES, rawServiceId)
        ? SERVICES[rawServiceId]
        : null;

    const customServiceName = sanitizeText(body?.serviceName, 120);
    const serviceName =
      knownService?.name ||
      customServiceName ||
      (delta > 0 ? modalityMeta.defaultActionLabel : `Ajuste manual (${modalityMeta.shortLabel})`);
    const note = sanitizeText(body?.note, 180);

    const { users, ledger, records } = await getCollections();
    const now = new Date();
    let userId: ObjectId | null = null;

    if (rawUserId) {
      if (!ObjectId.isValid(rawUserId)) {
        return json({ error: 'Cliente inválido.' }, { status: 400 });
      }
      userId = new ObjectId(rawUserId);
    } else if (rawRecordId) {
      if (!ObjectId.isValid(rawRecordId)) {
        return json({ error: 'Cadastro de cliente inválido.' }, { status: 400 });
      }
      if (delta < 0) {
        return json(
          { error: 'Esta cliente ainda não possui pontos para remover.' },
          { status: 400 }
        );
      }

      const rec = await records.findOne({ _id: new ObjectId(rawRecordId) });
      if (!rec) {
        return json({ error: 'Cadastro de cliente não encontrado.' }, { status: 404 });
      }

      // Se já existe em users pelo mesmo telefone, vincula; senão cria conta pré-cadastrada (claimável em /conta)
      const existingByPhone = await users.findOne({ phone: rec.phone });
      if (existingByPhone && existingByPhone._id) {
        userId = existingByPhone._id;
      } else {
        const placeholderEmail = `whatsapp.${rec.phone}@pendente.beautyroom.local`;
        const insertRes = await users.insertOne({
          name: rec.name,
          email: placeholderEmail,
          phone: rec.phone,
          cpf: '',
          passwordHash: '',
          pointsBalance: 0,
          lifetimePoints: 0,
          rewardsRedeemed: 0,
          referralPointsBalance: 0,
          referralLifetimePoints: 0,
          referralRewardsRedeemed: 0,
          socialPointsBalance: 0,
          socialLifetimePoints: 0,
          socialRewardsRedeemed: 0,
          createdAt: now,
          updatedAt: now
        });
        userId = insertRes.insertedId;
      }
    } else {
      return json({ error: 'Selecione uma cliente para lançar pontos.' }, { status: 400 });
    }

    const filter: Record<string, unknown> = { _id: userId };
    if (delta < 0) {
      filter[modalityFields.balance] = { $gte: Math.abs(delta) };
    }

    const incFields: Record<string, number> = { [modalityFields.balance]: delta };
    if (delta > 0) {
      incFields[modalityFields.lifetime] = delta;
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
              ? `Saldo insuficiente em ${modalityMeta.label} para remover esta quantidade de pontos.`
              : 'Cliente não encontrada.'
        },
        { status: 400 }
      );
    }

    const updatedBalance = Number(updatedUser[modalityFields.balance] ?? 0);
    const ledgerEntry = {
      userId,
      modality,
      type: delta > 0 ? ('earn' as const) : ('adjust' as const),
      delta,
      balanceAfter: updatedBalance,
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
