import { json } from '@sveltejs/kit';
import {
  checkRateLimit,
  createSession,
  isAuthenticatedAdmin,
  verifyAdminPassword
} from '$lib/server/auth';
import { DatabaseUnavailableError } from '$lib/server/db';
import { readSecret } from '$lib/server/secrets';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies }) => {
  try {
    const authenticated = await isAuthenticatedAdmin(cookies);
    return json({ authenticated });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ authenticated: false, dbUnavailable: true });
    }
    return json({ authenticated: false });
  }
};

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`admin-login:${ip}`, 8, 15 * 60 * 1000)) {
    return json(
      { error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.' },
      { status: 429 }
    );
  }

  try {
    const configured = readSecret('admin_password', 'ADMIN_PASSWORD');
    if (!configured) {
      return json(
        {
          error:
            'ADMIN_PASSWORD não configurada no servidor. Defina ADMIN_PASSWORD no .env local ou o Docker Secret admin_password.'
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!verifyAdminPassword(password)) {
      return json({ error: 'Senha administrativa incorreta.' }, { status: 401 });
    }

    await createSession(cookies, 'admin', null);
    return json({ authenticated: true });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Erro ao autenticar no painel administrativo.' }, { status: 500 });
  }
};
