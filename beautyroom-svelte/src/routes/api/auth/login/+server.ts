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
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`login:${ip}`, 12, 15 * 60 * 1000)) {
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
      return json(
        {
          error:
            'Você já tem pontos acumulados no estúdio! Clique em "Criar conta grátis" usando este mesmo WhatsApp para criar sua senha e ver seus pontos.'
        },
        { status: 409 }
      );
    }

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return json({ error: 'E-mail/WhatsApp ou senha incorretos.' }, { status: 401 });
    }

    await users.updateOne(
      { _id: user._id },
      { $set: { lastLoginAt: new Date(), updatedAt: new Date() } }
    );
    await createSession(cookies, 'client', user._id);

    return json({ user: serializeClient(user) });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Não foi possível realizar o login agora.' }, { status: 500 });
  }
};
