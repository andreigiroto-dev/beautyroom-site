import { json } from '@sveltejs/kit';
import { ObjectId } from 'mongodb';
import {
  getModalityUserFields,
  LOYALTY_MODALITY_META,
  parseLoyaltyModality
} from '$lib/loyalty';
import { sanitizeText } from '$lib/security';
import { getAuthenticatedAdmin, serializeClient } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections, getLoyaltySettings } from '$lib/server/db';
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

    const modality = parseLoyaltyModality(body?.modality);
    const modalityMeta = LOYALTY_MODALITY_META[modality];
    const modalityFields = getModalityUserFields(modality);

    const [{ users, ledger }, settings] = await Promise.all([
      getCollections(),
      getLoyaltySettings()
    ]);

    const modalityCfg = settings.modalities[modality];
    const cost = modalityCfg.pointsPerReward;
    const rewardLabel =
      sanitizeText(body?.rewardName, 120) ||
      modalityCfg.rewardTitle ||
      `Brinde (${modalityMeta.label})`;
    const note = sanitizeText(body?.note, 180);

    const userId = new ObjectId(rawUserId);
    const now = new Date();

    // Operação atômica: só desconta se o saldo da modalidade for >= cost (evita resgate duplicado)
    const updatedUser = await users.findOneAndUpdate(
      { _id: userId, [modalityFields.balance]: { $gte: cost } },
      {
        $inc: {
          [modalityFields.balance]: -cost,
          [modalityFields.redeemed]: 1
        },
        $set: { updatedAt: now }
      },
      { returnDocument: 'after' }
    );

    if (!updatedUser) {
      return json(
        {
          error: `A cliente ainda não possui ${cost} pontos disponíveis em ${modalityMeta.label} para resgate.`
        },
        { status: 400 }
      );
    }

    const updatedBalance = Number(updatedUser[modalityFields.balance] ?? 0);
    const ledgerEntry = {
      userId,
      modality,
      type: 'redeem' as const,
      delta: -cost,
      balanceAfter: updatedBalance,
      serviceId: null,
      serviceName: `Resgate (${modalityMeta.shortLabel}): ${rewardLabel}`,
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
    return json({ error: 'Não foi possível concluir o resgate.' }, { status: 500 });
  }
};
