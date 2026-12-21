import { json } from '@sveltejs/kit';
import { sanitizeText } from '$lib/security';
import { formatPhoneBR, isAuthenticatedAdmin, serializeClient } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections, getLoyaltySettings } from '$lib/server/db';
import type { RequestHandler } from './$types';

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const GET: RequestHandler = async ({ url, cookies }) => {
  try {
    if (!(await isAuthenticatedAdmin(cookies))) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const q = sanitizeText(url.searchParams.get('q') || '', 80);
    const onlyReady = url.searchParams.get('ready') === '1';

    const [{ users, ledger, records }, settings] = await Promise.all([
      getCollections(),
      getLoyaltySettings()
    ]);

    const filter: Record<string, unknown> = {};
    const recordFilter: Record<string, unknown> = {};
    if (q) {
      const escaped = escapeRegex(q);
      const digitsOnly = q.replace(/\D/g, '');
      const orClauses: Record<string, unknown>[] = [
        { name: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } }
      ];
      const recOr: Record<string, unknown>[] = [{ name: { $regex: escaped, $options: 'i' } }];
      if (digitsOnly.length >= 3) {
        orClauses.push({ phone: { $regex: escapeRegex(digitsOnly) } });
        recOr.push({ phone: { $regex: escapeRegex(digitsOnly) } });
      }
      filter.$or = orClauses;
      recordFilter.$or = recOr;
    }

    const attGoal = settings.modalities.attendance.pointsPerReward;
    const refGoal = settings.modalities.referral.pointsPerReward;
    const socGoal = settings.modalities.social.pointsPerReward;

    if (onlyReady) {
      const readyOr: Record<string, unknown>[] = [
        { pointsBalance: { $gte: attGoal } },
        { referralPointsBalance: { $gte: refGoal } },
        { socialPointsBalance: { $gte: socGoal } }
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: readyOr }];
        delete filter.$or;
      } else {
        filter.$or = readyOr;
      }
    }

    const [clientDocs, allStatsAgg, allUserPhones, studioRecords] = await Promise.all([
      users.find(filter).sort({ updatedAt: -1, createdAt: -1 }).limit(150).toArray(),
      users
        .aggregate<{
          totalClients: number;
          readyToRedeem: number;
          totalLifetimePoints: number;
          totalRewardsRedeemed: number;
        }>([
          {
            $group: {
              _id: null,
              totalClients: { $sum: 1 },
              readyToRedeem: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $gte: [{ $ifNull: ['$pointsBalance', 0] }, attGoal] },
                        { $gte: [{ $ifNull: ['$referralPointsBalance', 0] }, refGoal] },
                        { $gte: [{ $ifNull: ['$socialPointsBalance', 0] }, socGoal] }
                      ]
                    },
                    1,
                    0
                  ]
                }
              },
              totalLifetimePoints: {
                $sum: {
                  $add: [
                    { $ifNull: ['$lifetimePoints', 0] },
                    { $ifNull: ['$referralLifetimePoints', 0] },
                    { $ifNull: ['$socialLifetimePoints', 0] }
                  ]
                }
              },
              totalRewardsRedeemed: {
                $sum: {
                  $add: [
                    { $ifNull: ['$rewardsRedeemed', 0] },
                    { $ifNull: ['$referralRewardsRedeemed', 0] },
                    { $ifNull: ['$socialRewardsRedeemed', 0] }
                  ]
                }
              }
            }
          }
        ])
        .toArray(),
      users.find({}, { projection: { phone: 1 } }).toArray(),
      onlyReady
        ? Promise.resolve([])
        : records.find(recordFilter).sort({ name: 1 }).limit(150).toArray()
    ]);

    const existingPhones = new Set(allUserPhones.map((u) => u.phone));
    const unlinkedRecords = studioRecords
      .filter((r) => !existingPhones.has(r.phone))
      .map((r) => ({
        recordId: String(r._id),
        name: r.name,
        phone: r.phone,
        phoneFormatted: formatPhoneBR(r.phone)
      }));

    const clientIds = clientDocs.map((c) => c._id!).filter(Boolean);
    const recentEntries =
      clientIds.length > 0
        ? await ledger
            .find({ userId: { $in: clientIds } })
            .sort({ createdAt: -1 })
            .limit(350)
            .toArray()
        : [];

    const ledgerByUser = new Map<string, Array<Record<string, unknown>>>();
    for (const entry of recentEntries) {
      const uid = String(entry.userId);
      const list = ledgerByUser.get(uid) || [];
      if (list.length < 15) {
        list.push({
          id: String(entry._id),
          modality: entry.modality || 'attendance',
          type: entry.type,
          delta: entry.delta,
          balanceAfter: entry.balanceAfter,
          serviceId: entry.serviceId || null,
          serviceName: entry.serviceName,
          note: entry.note || '',
          createdBy: entry.createdBy || 'admin',
          createdAt: entry.createdAt.toISOString()
        });
        ledgerByUser.set(uid, list);
      }
    }

    const stats = allStatsAgg[0] || {
      totalClients: 0,
      readyToRedeem: 0,
      totalLifetimePoints: 0,
      totalRewardsRedeemed: 0
    };

    return json({
      stats,
      settings: {
        pointsPerReward: settings.pointsPerReward,
        rewardTitle: settings.rewardTitle,
        rewardDescription: settings.rewardDescription,
        isActive: settings.isActive,
        modalities: settings.modalities
      },
      clients: clientDocs.map((doc) => ({
        ...serializeClient(doc),
        history: ledgerByUser.get(String(doc._id)) || []
      })),
      unlinkedRecords
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Erro ao carregar clientes.' }, { status: 500 });
  }
};
