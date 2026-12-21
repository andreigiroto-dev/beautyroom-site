import { json } from '@sveltejs/kit';
import {
  LOYALTY_MODALITY_KEYS,
  LOYALTY_MODALITY_META,
  normalizeModalitiesConfig,
  type LoyaltyModalitiesConfig,
  type LoyaltyModality
} from '$lib/loyalty';
import { sanitizeText } from '$lib/security';
import { getAuthenticatedAdmin } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections, getLoyaltySettings } from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ request, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const body = await request.json();
    const currentSettings = await getLoyaltySettings();
    const currentModalities = normalizeModalitiesConfig(currentSettings);
    const incomingModalities =
      body?.modalities && typeof body.modalities === 'object' ? body.modalities : null;

    const nextModalities = {} as LoyaltyModalitiesConfig;

    for (const key of LOYALTY_MODALITY_KEYS) {
      const meta = LOYALTY_MODALITY_META[key];
      const base = currentModalities[key];
      const src =
        incomingModalities && incomingModalities[key] && typeof incomingModalities[key] === 'object'
          ? (incomingModalities[key] as Record<string, unknown>)
          : key === 'attendance'
            ? (body as Record<string, unknown>)
            : {};

      const pointsPerReward = Number(src.pointsPerReward ?? base.pointsPerReward);
      const defaultPointsPerAction = Number(
        src.defaultPointsPerAction ?? base.defaultPointsPerAction
      );
      const rewardTitle = sanitizeText(src.rewardTitle ?? base.rewardTitle, 100);
      const rewardDescription = sanitizeText(src.rewardDescription ?? base.rewardDescription, 320);
      const isActive = src.isActive !== undefined ? src.isActive !== false : base.isActive;

      if (!Number.isInteger(pointsPerReward) || pointsPerReward < 1 || pointsPerReward > 50) {
        return json(
          {
            error: `Meta de pontos inválida em ${meta.label} (use número inteiro entre 1 e 50).`
          },
          { status: 400 }
        );
      }
      if (
        !Number.isInteger(defaultPointsPerAction) ||
        defaultPointsPerAction < 1 ||
        defaultPointsPerAction > 20
      ) {
        return json(
          {
            error: `Pontos padrão inválidos em ${meta.label} (use número inteiro entre 1 e 20).`
          },
          { status: 400 }
        );
      }
      if (rewardTitle.length < 3) {
        return json(
          { error: `Informe um nome para o prêmio de ${meta.label} (mínimo 3 caracteres).` },
          { status: 400 }
        );
      }

      nextModalities[key as LoyaltyModality] = {
        pointsPerReward,
        defaultPointsPerAction,
        rewardTitle,
        rewardDescription,
        isActive
      };
    }

    const { settings } = await getCollections();
    const updated = {
      pointsPerReward: nextModalities.attendance.pointsPerReward,
      rewardTitle: nextModalities.attendance.rewardTitle,
      rewardDescription: nextModalities.attendance.rewardDescription,
      isActive: nextModalities.attendance.isActive,
      modalities: nextModalities,
      updatedAt: new Date()
    };

    await settings.updateOne({ _id: 'default' }, { $set: updated }, { upsert: true });
    registrarLog(
      'info',
      `Auditoria: configurações do Clube Fidelidade atualizadas por ${admin.username}`,
      {
        categoria: 'auditoria',
        acao: 'fidelidade.configurar_premio',
        ator: admin.username,
        alvo: 'loyalty_settings:default',
        detalhes: JSON.stringify({
          attendanceGoal: nextModalities.attendance.pointsPerReward,
          referralGoal: nextModalities.referral.pointsPerReward,
          socialGoal: nextModalities.social.pointsPerReward
        })
      },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({
      settings: {
        pointsPerReward: updated.pointsPerReward,
        rewardTitle: updated.rewardTitle,
        rewardDescription: updated.rewardDescription,
        isActive: updated.isActive,
        modalities: updated.modalities
      }
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível salvar as configurações do programa.' }, { status: 500 });
  }
};
