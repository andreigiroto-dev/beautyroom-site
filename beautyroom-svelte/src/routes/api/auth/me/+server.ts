import { json } from '@sveltejs/kit';
import { isValidCPF, sanitizeText } from '$lib/security';
import {
  getAuthenticatedClient,
  hashPassword,
  serializeClient,
  verifyPassword
} from '$lib/server/auth';
import {
  DatabaseUnavailableError,
  DEFAULT_LOYALTY_SETTINGS,
  getCollections,
  getLoyaltySettings
} from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, locals }) => {
  try {
    const settings = await getLoyaltySettings();
    const publicSettings = {
      pointsPerReward: settings.pointsPerReward,
      rewardTitle: settings.rewardTitle,
      rewardDescription: settings.rewardDescription,
      isActive: settings.isActive
    };

    const user = await getAuthenticatedClient(cookies);
    if (!user) {
      return json({ authenticated: false, user: null, ledger: [], settings: publicSettings });
    }
    locals.authUser = { id: String(user._id), name: user.name };

    const { ledger } = await getCollections();
    const entries = await ledger
      .find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();

    return json({
      authenticated: true,
      user: serializeClient(user),
      settings: publicSettings,
      ledger: entries.map((item) => ({
        id: String(item._id),
        type: item.type,
        delta: item.delta,
        balanceAfter: item.balanceAfter,
        serviceId: item.serviceId || null,
        serviceName: item.serviceName,
        note: item.note || '',
        createdAt: item.createdAt.toISOString()
      }))
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({
        authenticated: false,
        user: null,
        ledger: [],
        settings: DEFAULT_LOYALTY_SETTINGS,
        dbUnavailable: true
      });
    }
    return json({
      authenticated: false,
      user: null,
      ledger: [],
      settings: DEFAULT_LOYALTY_SETTINGS
    });
  }
};

export const PATCH: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
  try {
    const user = await getAuthenticatedClient(cookies);
    if (!user || !user._id) {
      return json({ error: 'Sessão expirada. Faça login novamente.' }, { status: 401 });
    }
    locals.authUser = { id: String(user._id), name: user.name };

    const body = await request.json();
    const updates: Record<string, unknown> = { updatedAt: new Date() };

    if (typeof body?.name === 'string') {
      const name = sanitizeText(body.name, 80);
      if (name.length < 3) {
        return json({ error: 'Nome deve ter pelo menos 3 caracteres.' }, { status: 400 });
      }
      updates.name = name;
    }

    if (typeof body?.cpf === 'string') {
      const cpfRaw = body.cpf.replace(/\D/g, '');
      if (cpfRaw && !isValidCPF(cpfRaw)) {
        return json({ error: 'CPF inválido.' }, { status: 400 });
      }
      updates.cpf = cpfRaw;
    }

    if (body?.newPassword) {
      const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
      if (!(await verifyPassword(currentPassword, user.passwordHash))) {
        registrarLog(
          'warn',
          'Falha na troca de senha de cliente (senha atual incorreta)',
          { categoria: 'autenticacao', evento: 'cliente_troca_senha_falha', motivo: 'senha_atual_incorreta', 'user.name': user.name, 'client.address': getClientAddress() },
          { sentryTraceId: locals.sentryTraceId }
        );
        return json({ error: 'Senha atual incorreta.' }, { status: 400 });
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        return json({ error: 'A nova senha deve ter entre 8 e 128 caracteres.' }, { status: 400 });
      }
      updates.passwordHash = await hashPassword(newPassword);
      registrarLog(
        'info',
        'Senha de cliente alterada com sucesso',
        { categoria: 'autenticacao', evento: 'cliente_troca_senha_ok', motivo: 'ok', 'user.name': user.name, 'client.address': getClientAddress() },
        { sentryTraceId: locals.sentryTraceId }
      );
    }

    const { users } = await getCollections();
    await users.updateOne({ _id: user._id }, { $set: updates });
    const updated = await users.findOne({ _id: user._id });

    return json({ user: updated ? serializeClient(updated) : serializeClient(user) });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível atualizar seu perfil.' }, { status: 500 });
  }
};
