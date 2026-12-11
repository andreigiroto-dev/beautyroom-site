import { json } from '@sveltejs/kit';
import { sanitizeText } from '$lib/security';
import {
  checkRateLimit,
  createSession,
  normalizePhoneBR,
  serializeClient,
  verifyPassword
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`login:${ip}`, 12, 15 * 60 * 1000)) {
    registrarLog(
      'warn',
      'Bloqueio por excesso de tentativas no login de cliente',
      { categoria: 'autenticacao', evento: 'cliente_login_bloqueado', motivo: 'rate_limit', 'client.address': ip },
      { sentryTraceId: locals.sentryTraceId }
    );
    return json(
      { error: 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const rawIdentifier = sanitizeText(body?.identifier, 100);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!rawIdentifier || !password) {
      return json({ error: 'Informe seu e-mail ou WhatsApp e sua senha.' }, { status: 400 });
    }

    const isEmail = rawIdentifier.includes('@');
    const query = isEmail
      ? { email: rawIdentifier.toLowerCase() }
      : { phone: normalizePhoneBR(rawIdentifier) };

    if (!isEmail && query.phone && query.phone.length < 10) {
      return json({ error: 'Credenciais inválidas.' }, { status: 401 });
    }

    const { users } = await getCollections();
    const user = await users.findOne(query);

    if (user && !user.passwordHash) {
      registrarLog(
        'warn',
        'Tentativa de login em conta de cliente sem senha cadastrada',
        { categoria: 'autenticacao', evento: 'cliente_login_falha', motivo: 'conta_pendente_ativacao', 'user.name': user.name, 'client.address': ip },
        { sentryTraceId: locals.sentryTraceId }
      );
      return json(
        {
          error:
            'Você já tem pontos acumulados no estúdio! Clique em "Criar conta grátis" usando este mesmo WhatsApp para criar sua senha e ver seus pontos.'
        },
        { status: 409 }
      );
    }

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      registrarLog(
        'warn',
        'Falha no login de cliente',
        {
          categoria: 'autenticacao',
          evento: 'cliente_login_falha',
          motivo: user ? 'senha_incorreta' : 'usuario_inexistente',
          'user.name': user?.name || '',
          'client.address': ip
        },
        { sentryTraceId: locals.sentryTraceId }
      );
      return json({ error: 'E-mail/WhatsApp ou senha incorretos.' }, { status: 401 });
    }

    await users.updateOne(
      { _id: user._id },
      { $set: { lastLoginAt: new Date(), updatedAt: new Date() } }
    );
    await createSession(cookies, 'client', user._id);
    locals.authUser = { id: String(user._id), name: user.name };
    registrarLog(
      'info',
      'Login de cliente realizado com sucesso',
      { categoria: 'autenticacao', evento: 'cliente_login_ok', motivo: 'ok', 'user.name': user.name, 'client.address': ip },
      { sentryTraceId: locals.sentryTraceId }
    );

    return json({ user: serializeClient(user) });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível realizar o login agora.' }, { status: 500 });
  }
};
