import { json } from '@sveltejs/kit';
import { ObjectId } from 'mongodb';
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

    const [{ users, ledger }, settings] = await Promise.all([
      getCollections(),
      getLoyaltySettings()
    ]);

    const cost = settings.pointsPerReward;
    const rewardLabel =
      sanitizeText(body?.rewardName, 120) || settings.rewardTitle || 'Procedimento Brinde (Fidelidade)';
    const note = sanitizeText(body?.note, 180);

    const userId = new ObjectId(rawUserId);
    const now = new Date();

    // Operação atômica: só desconta se o saldo atual for >= cost (evita resgate duplicado)
    const updatedUser = await users.findOneAndUpdate(
      { _id: userId, pointsBalance: { $gte: cost } },
      {
        $inc: { pointsBalance: -cost, rewardsRedeemed: 1 },
        $set: { updatedAt: now }
      },
      { returnDocument: 'after' }
    );

    if (!updatedUser) {
      return json(
        { error: `A cliente ainda não possui ${cost} pontos disponíveis para resgate.` },
        { status: 400 }
      );
    }

    const ledgerEntry = {
      userId,
      type: 'redeem' as const,
      delta: -cost,
      balanceAfter: updatedUser.pointsBalance,
      serviceId: null,
      serviceName: `Resgate: ${rewardLabel}`,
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
