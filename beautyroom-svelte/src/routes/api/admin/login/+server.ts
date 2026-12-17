import { json } from '@sveltejs/kit';
import { sanitizeText } from '$lib/security';
import {
  checkRateLimit,
  createSession,
  destroySession,
  getAuthenticatedAdminSession,
  getPendingAdmin2faUsername,
  verifyPassword
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { decryptTotpSecret, verifyTotpCode } from '$lib/server/totp';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, locals }) => {
  try {
    const sessionAuth = await getAuthenticatedAdminSession(cookies);
    if (sessionAuth) {
      locals.authUser = { id: sessionAuth.admin.username, name: sessionAuth.admin.username };
    }
    return json({
      authenticated: Boolean(sessionAuth),
      admin: sessionAuth?.admin || null,
      sessionExpiresAt: sessionAuth ? sessionAuth.expiresAt.toISOString() : null
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ authenticated: false, admin: null, sessionExpiresAt: null, dbUnavailable: true });
    }
    return json({ authenticated: false, admin: null, sessionExpiresAt: null });
  }
};

export const POST: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`admin-login:${ip}`, 12, 15 * 60 * 1000)) {
    registrarLog(
      'warn',
      'Bloqueio por tentativas excessivas no login admin',
      { categoria: 'autenticacao', evento: 'admin_login_bloqueado', motivo: 'rate_limit', 'client.address': ip },
      { sentryTraceId: locals.sentryTraceId }
    );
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
        registrarLog(
          'warn',
          'Bloqueio por excesso de tentativas no 2FA admin',
          { categoria: 'autenticacao', evento: 'admin_2fa_bloqueado', motivo: 'rate_limit', 'user.name': pendingUsername, 'client.address': ip },
          { sentryTraceId: locals.sentryTraceId }
        );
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
        registrarLog(
          'warn',
          'Falha na verificação 2FA do admin',
          { categoria: 'autenticacao', evento: 'admin_2fa_falha', motivo: 'codigo_invalido_ou_reutilizado', 'user.name': admin.username, 'client.address': ip },
          { sentryTraceId: locals.sentryTraceId }
        );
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
      const sessionExpiresAt = await createSession(cookies, 'admin', null, admin.username);
      locals.authUser = { id: admin.username, name: admin.username };
      registrarLog(
        'info',
        'Login administrativo com 2FA concluído',
        { categoria: 'autenticacao', evento: 'admin_login_ok', motivo: 'ok', 'user.name': admin.username, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );

      return json({
        authenticated: true,
        sessionExpiresAt: sessionExpiresAt.toISOString(),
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
      registrarLog(
        'warn',
        'Tentativa de login admin com usuário inexistente',
        { categoria: 'autenticacao', evento: 'admin_login_falha', motivo: 'usuario_inexistente', 'user.name': username, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );
      return json({ error: 'Usuário ou senha inválidos.' }, { status: 401 });
    }

    if (!admin.isConfigured || !admin.totpEnabled || !admin.passwordHash) {
      registrarLog(
        'warn',
        'Tentativa de login admin em conta pendente de ativação',
        { categoria: 'autenticacao', evento: 'admin_login_falha', motivo: 'conta_nao_ativada', 'user.name': admin.username, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );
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
      registrarLog(
        'warn',
        'Tentativa de login admin com senha incorreta',
        { categoria: 'autenticacao', evento: 'admin_login_falha', motivo: 'senha_incorreta', 'user.name': admin.username, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );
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
