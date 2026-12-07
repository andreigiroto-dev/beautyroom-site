import { json } from '@sveltejs/kit';
import { sanitizeText } from '$lib/security';
import {
  checkRateLimit,
  createSession,
  destroySession,
  getAuthenticatedAdmin,
  getPendingAdmin2faUsername,
  verifyPassword
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { decryptTotpSecret, verifyTotpCode } from '$lib/server/totp';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    return json({
      authenticated: Boolean(admin),
      admin
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ authenticated: false, admin: null, dbUnavailable: true });
    }
    return json({ authenticated: false, admin: null });
  }
};

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`admin-login:${ip}`, 12, 15 * 60 * 1000)) {
    return json(
      { error: 'Muitas tentativas de acesso. Aguarde 15 minutos e tente novamente.' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const step = body?.step === 'totp' ? 'totp' : 'credentials';
    const { adminUsers } = await getCollections();

    // ETAPA 2: Validação do código de 6 dígitos do Google Authenticator
    if (step === 'totp') {
      const pendingUsername = await getPendingAdmin2faUsername(cookies);
      if (!pendingUsername) {
        return json(
          { error: 'Sessão de verificação expirada. Digite usuário e senha novamente.', restart: true },
          { status: 401 }
        );
      }

      if (!checkRateLimit(`admin-totp:${ip}:${pendingUsername}`, 6, 5 * 60 * 1000)) {
        await destroySession(cookies, 'admin_2fa_pending');
        return json(
          { error: 'Muitas tentativas de código 2FA. Faça login novamente.', restart: true },
          { status: 429 }
        );
      }

      const code = sanitizeText(body?.code, 12).replace(/\D/g, '');
      const admin = await adminUsers.findOne({
        username: pendingUsername,
        isConfigured: true,
        totpEnabled: true
      });
      if (!admin || !admin.totpSecretEnc) {
        await destroySession(cookies, 'admin_2fa_pending');
        return json({ error: 'Conta administrativa não configurada.', restart: true }, { status: 401 });
      }

      const plainSecret = decryptTotpSecret(admin.totpSecretEnc);
      const check = verifyTotpCode(plainSecret, code, admin.lastTotpStep);
      if (!check.valid || check.step === null) {
        return json(
          { error: 'Código do Google Authenticator inválido ou já utilizado. Aguarde o próximo código.' },
          { status: 401 }
        );
      }

      await adminUsers.updateOne(
        { _id: admin._id },
        {
          $set: {
            lastTotpStep: check.step,
            lastLoginAt: new Date(),
            updatedAt: new Date()
          }
        }
      );

      await destroySession(cookies, 'admin_2fa_pending');
      await createSession(cookies, 'admin', null, admin.username);

      return json({
        authenticated: true,
        admin: {
          username: admin.username,
          displayName: admin.displayName,
          role: admin.role
        }
      });
    }

    // ETAPA 1: Validação de usuário + senha pessoal
    const username = sanitizeText(body?.username, 40).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      return json({ error: 'Informe o usuário e a senha.' }, { status: 400 });
    }

    const admin = await adminUsers.findOne({ username });
    if (!admin) {
      return json({ error: 'Usuário ou senha inválidos.' }, { status: 401 });
    }

    if (!admin.isConfigured || !admin.totpEnabled || !admin.passwordHash) {
      return json(
        {
          needsSetup: true,
          error:
            'Esta conta ainda não concluiu o primeiro acesso. Clique na aba "Primeiro acesso / Ativar 2FA" para cadastrar sua senha e configurar o Google Authenticator.'
        },
        { status: 409 }
      );
    }

    const passOk = await verifyPassword(password, admin.passwordHash);
    if (!passOk) {
      return json({ error: 'Usuário ou senha inválidos.' }, { status: 401 });
    }

    await destroySession(cookies, 'admin_2fa_pending');
    await createSession(cookies, 'admin_2fa_pending', null, admin.username);

    return json({
      requiresTotp: true,
      username: admin.username,
      displayName: admin.displayName
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Erro ao autenticar no painel administrativo.' }, { status: 500 });
  }
};
