import { json } from '@sveltejs/kit';
import { ObjectId } from 'mongodb';
import {
  getAuthenticatedAdmin,
  hashPassword,
  normalizePhoneBR
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    const body = await request.json();
    const rawUserId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    const phone = normalizePhoneBR(body?.phone);
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      return json(
        { error: 'A nova senha da cliente deve ter entre 8 e 128 caracteres.' },
        { status: 400 }
      );
    }

    const { users, sessions } = await getCollections();
    let user = null;

    if (rawUserId) {
      if (!ObjectId.isValid(rawUserId)) {
        return json({ error: 'ID de cliente inválido.' }, { status: 400 });
      }
      user = await users.findOne({ _id: new ObjectId(rawUserId) });
    } else if (phone.length >= 10) {
      user = await users.findOne({ phone });
    } else {
      return json({ error: 'Informe a cliente para redefinir a senha.' }, { status: 400 });
    }

    if (!user || !user._id) {
      return json(
        {
          error:
            'Esta cliente ainda não possui conta de acesso no Clube Fidelidade (/conta). Ela precisa criar a conta primeiro ou receber pontos no clube.'
        },
        { status: 404 }
      );
    }

    const passwordHash = await hashPassword(newPassword);
    const now = new Date();

    await users.updateOne(
      { _id: user._id },
      { $set: { passwordHash, updatedAt: now } }
    );

    // Encerra sessões ativas da cliente para exigir login com a nova senha
    await sessions.deleteMany({ userId: user._id, role: 'client' });

    const ip = getClientAddress();
    registrarLog(
      'info',
      `Senha de cliente redefinida pelo admin ${admin.username}`,
      {
        categoria: 'autenticacao',
        evento: 'cliente_senha_reset_admin',
        motivo: 'reset_administrativo',
        'user.name': user.name,
        'client.address': ip
      },
      { sentryTraceId: locals.sentryTraceId }
    );
    registrarLog(
      'info',
      `Auditoria: ${admin.username} redefiniu a senha da cliente ${user.name}`,
      {
        categoria: 'auditoria',
        acao: 'clientes.redefinir_senha',
        ator: admin.username,
        alvo: String(user._id),
        detalhes: '{}'
      },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({
      ok: true,
      message: `Senha de ${user.name} atualizada com sucesso! Sessões antigas foram encerradas.`
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível atualizar a senha da cliente.' }, { status: 500 });
  }
};
