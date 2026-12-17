import { json } from '@sveltejs/kit';
import { sanitizeText } from '$lib/security';
import {
  checkRateLimit,
  createSession,
  hashPassword,
  verifyAdminPassword
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateLocalQrDataUrl,
  generateTotpSecret,
  verifyTotpCode
} from '$lib/server/totp';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`admin-setup:${ip}`, 10, 15 * 60 * 1000)) {
    registrarLog(
      'warn',
      'Bloqueio por excesso de tentativas na ativação admin 2FA',
      { categoria: 'autenticacao', evento: 'admin_setup_bloqueado', motivo: 'rate_limit', 'client.address': ip },
      { sentryTraceId: locals.sentryTraceId }
    );
    return json(
      { error: 'Muitas tentativas de ativação. Aguarde alguns minutos.' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const action = body?.action === 'complete' ? 'complete' : 'init';
    const username = sanitizeText(body?.username, 40).toLowerCase();
    const activationKey = typeof body?.activationKey === 'string' ? body.activationKey.trim() : '';

    if (!username || !activationKey) {
      return json(
        { error: 'Informe o usuário administrativo e a chave de ativação.' },
        { status: 400 }
      );
    }

    if (!verifyAdminPassword(activationKey)) {
      registrarLog(
        'warn',
        'Falha na ativação admin 2FA (chave de ativação inválida)',
        { categoria: 'autenticacao', evento: 'admin_setup_falha', motivo: 'chave_ativacao_invalida', 'user.name': username, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );
      return json({ error: 'Chave de ativação inválida.' }, { status: 401 });
    }

    const { adminUsers } = await getCollections();
    const admin = await adminUsers.findOne({ username });

    if (!admin) {
      return json(
        { error: 'Usuário administrativo não encontrado. Utilize andrei.giroto ou thais.leite.' },
        { status: 404 }
      );
    }

    if (admin.isConfigured && admin.totpEnabled) {
      return json(
        {
          error:
            'Esta conta já está configurada com senha e Google Authenticator. Faça login normalmente na aba "Entrar".'
        },
        { status: 409 }
      );
    }

    if (action === 'init') {
      const secretBase32 = generateTotpSecret();
      const pendingEnc = encryptTotpSecret(secretBase32);
      const otpauthUri = buildOtpAuthUri(admin.username, secretBase32);
      const qrCodeDataUrl = await generateLocalQrDataUrl(otpauthUri);

      await adminUsers.updateOne(
        { _id: admin._id },
        {
          $set: {
            pendingTotpSecretEnc: pendingEnc,
            updatedAt: new Date()
          }
        }
      );

      return json({
        username: admin.username,
        displayName: admin.displayName,
        manualKey: secretBase32,
        qrCodeDataUrl
      });
    }

    // action === 'complete'
    const password = typeof body?.password === 'string' ? body.password : '';
    const totpCode = sanitizeText(body?.totpCode, 12).replace(/\D/g, '');

    if (password.length < 10 || password.length > 128) {
      return json(
        { error: 'Crie uma senha forte com pelo menos 10 caracteres.' },
        { status: 400 }
      );
    }
    if (!admin.pendingTotpSecretEnc) {
      return json(
        { error: 'Gere o QR Code do Google Authenticator antes de concluir a ativação.' },
        { status: 400 }
      );
    }

    const plainSecret = decryptTotpSecret(admin.pendingTotpSecretEnc);
    const check = verifyTotpCode(plainSecret, totpCode, null);
    if (!check.valid || check.step === null) {
      return json(
        {
          error:
            'Código de 6 dígitos do Google Authenticator inválido. Confira o app e tente novamente.'
        },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);
    const now = new Date();

    await adminUsers.updateOne(
      { _id: admin._id },
      {
        $set: {
          passwordHash,
          totpSecretEnc: admin.pendingTotpSecretEnc,
          pendingTotpSecretEnc: '',
          totpEnabled: true,
          isConfigured: true,
          lastTotpStep: check.step,
          lastLoginAt: now,
          updatedAt: now
        }
      }
    );

    const sessionExpiresAt = await createSession(cookies, 'admin', null, admin.username);
    locals.authUser = { id: admin.username, name: admin.username };
    registrarLog(
      'info',
      'Conta administrativa ativada com senha pessoal e Google Authenticator',
      { categoria: 'autenticacao', evento: 'admin_setup_ok', motivo: 'ok', 'user.name': admin.username, 'client.address': ip },
      { sentryTraceId: locals.sentryTraceId }
    );
    registrarLog(
      'info',
      `Auditoria: conta administrativa ${admin.username} ativada com 2FA`,
      { categoria: 'auditoria', acao: 'admin.ativar_2fa', ator: admin.username, alvo: admin.username, detalhes: '{}' },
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
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível concluir a ativação da conta.' }, { status: 500 });
  }
};
