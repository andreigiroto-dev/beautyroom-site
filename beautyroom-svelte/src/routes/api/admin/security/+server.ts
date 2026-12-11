import { json } from '@sveltejs/kit';
import { sanitizeText } from '$lib/security';
import {
  getAuthenticatedAdmin,
  hashPassword,
  verifyPassword
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { decryptTotpSecret, verifyTotpCode } from '$lib/server/totp';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, locals }) => {
  try {
    const current = await getAuthenticatedAdmin(cookies);
    if (!current) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: current.username, name: current.username };

    const { adminUsers } = await getCollections();
    const list = await adminUsers
      .find(
        {},
        {
          projection: {
            username: 1,
            displayName: 1,
            role: 1,
            isConfigured: 1,
            totpEnabled: 1,
            lastLoginAt: 1
          }
        }
      )
      .sort({ username: 1 })
      .toArray();

    return json({
      current,
      admins: list.map((a) => ({
        username: a.username,
        displayName: a.displayName,
        role: a.role,
        isConfigured: Boolean(a.isConfigured),
        totpEnabled: Boolean(a.totpEnabled),
        lastLoginAt: a.lastLoginAt ? a.lastLoginAt.toISOString() : null
      }))
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Erro ao carregar status de segurança.' }, { status: 500 });
  }
};

export const POST: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
  try {
    const current = await getAuthenticatedAdmin(cookies);
    if (!current) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: current.username, name: current.username };
    const ip = getClientAddress();

    const body = await request.json();
    const action = sanitizeText(body?.action, 30);
    const totpCode = sanitizeText(body?.totpCode, 12).replace(/\D/g, '');

    const { adminUsers, sessions } = await getCollections();
    const currentDoc = await adminUsers.findOne({ username: current.username });
    if (!currentDoc || !currentDoc.totpSecretEnc) {
      return json({ error: 'Conta atual inválida.' }, { status: 401 });
    }

    // Exige código 2FA válido do admin atual para ações sensíveis de segurança
    const plainSecret = decryptTotpSecret(currentDoc.totpSecretEnc);
    const check = verifyTotpCode(plainSecret, totpCode, currentDoc.lastTotpStep);
    if (!check.valid || check.step === null) {
      return json(
        { error: 'Informe um código válido (6 dígitos) do seu Google Authenticator para confirmar.' },
        { status: 400 }
      );
    }

    await adminUsers.updateOne(
      { _id: currentDoc._id },
      { $set: { lastTotpStep: check.step, updatedAt: new Date() } }
    );

    if (action === 'change_password') {
      const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

      if (!(await verifyPassword(currentPassword, currentDoc.passwordHash))) {
        return json({ error: 'Senha atual incorreta.' }, { status: 400 });
      }
      if (newPassword.length < 10 || newPassword.length > 128) {
        return json(
          { error: 'A nova senha deve ter entre 10 e 128 caracteres.' },
          { status: 400 }
        );
      }

      const newHash = await hashPassword(newPassword);
      await adminUsers.updateOne(
        { _id: currentDoc._id },
        { $set: { passwordHash: newHash, updatedAt: new Date() } }
      );
      registrarLog(
        'info',
        'Senha administrativa alterada',
        { categoria: 'autenticacao', evento: 'admin_troca_senha_ok', motivo: 'ok', 'user.name': current.username, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );
      registrarLog(
        'info',
        `Auditoria: ${current.username} alterou a própria senha administrativa`,
        { categoria: 'auditoria', acao: 'admin.troca_senha', ator: current.username, alvo: current.username, detalhes: '{}' },
        { sentryTraceId: locals.sentryTraceId }
      );

      return json({ ok: true, message: 'Sua senha administrativa foi atualizada com sucesso.' });
    }

    if (action === 'reset_user') {
      const targetUsername = sanitizeText(body?.targetUsername, 40).toLowerCase();
      if (!targetUsername) {
        return json({ error: 'Informe o usuário a redefinir.' }, { status: 400 });
      }
      const target = await adminUsers.findOne({ username: targetUsername });
      if (!target) {
        return json({ error: 'Usuário não encontrado.' }, { status: 404 });
      }

      await adminUsers.updateOne(
        { _id: target._id },
        {
          $set: {
            passwordHash: '',
            totpSecretEnc: '',
            pendingTotpSecretEnc: '',
            totpEnabled: false,
            isConfigured: false,
            lastTotpStep: null,
            updatedAt: new Date()
          }
        }
      );
      await sessions.deleteMany({ adminUsername: target.username });
      registrarLog(
        'info',
        'Reset de senha e 2FA de conta administrativa',
        { categoria: 'autenticacao', evento: 'admin_reset_2fa', motivo: 'reset_manual', 'user.name': target.username, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );
      registrarLog(
        'info',
        `Auditoria: ${current.username} redefiniu senha e 2FA de ${target.username}`,
        { categoria: 'auditoria', acao: 'admin.reset_2fa', ator: current.username, alvo: target.username, detalhes: '{}' },
        { sentryTraceId: locals.sentryTraceId }
      );

      return json({
        ok: true,
        message: `Acesso de ${target.username} redefinido. No próximo acesso basta usar "Primeiro acesso / Ativar 2FA" para cadastrar nova senha e novo celular.`
      });
    }

    return json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Erro ao executar ação de segurança.' }, { status: 500 });
  }
};
