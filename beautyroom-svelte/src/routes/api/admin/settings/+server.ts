import { json } from '@sveltejs/kit';
import { sanitizeText } from '$lib/security';
import { isAuthenticatedAdmin } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ request, cookies }) => {
  try {
    if (!(await isAuthenticatedAdmin(cookies))) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const body = await request.json();
    const pointsPerReward = Number(body?.pointsPerReward);
    const rewardTitle = sanitizeText(body?.rewardTitle, 100);
    const rewardDescription = sanitizeText(body?.rewardDescription, 320);
    const isActive = body?.isActive !== false;

    if (!Number.isInteger(pointsPerReward) || pointsPerReward < 3 || pointsPerReward > 30) {
      return json(
        { error: 'A meta de pontos para resgate deve ser um número inteiro entre 3 e 30.' },
        { status: 400 }
      );
    }
    if (rewardTitle.length < 3) {
      return json({ error: 'Informe um nome para o prêmio (mínimo 3 caracteres).' }, { status: 400 });
    }

    const { settings } = await getCollections();
    const updated = {
      pointsPerReward,
      rewardTitle,
      rewardDescription,
      isActive,
      updatedAt: new Date()
    };

    await settings.updateOne({ _id: 'default' }, { $set: updated }, { upsert: true });

    return json({
      settings: {
        pointsPerReward: updated.pointsPerReward,
        rewardTitle: updated.rewardTitle,
        rewardDescription: updated.rewardDescription,
        isActive: updated.isActive
      }
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível salvar as configurações do programa.' }, { status: 500 });
  }
};
