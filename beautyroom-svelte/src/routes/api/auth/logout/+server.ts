import { json } from '@sveltejs/kit';
import { destroySession, getAuthenticatedClient } from '$lib/server/auth';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies, locals, getClientAddress }) => {
  const ip = getClientAddress();
  const user = await getAuthenticatedClient(cookies).catch(() => null);
  await destroySession(cookies, 'client');
  registrarLog(
    'info',
    'Logout de cliente realizado',
    {
      categoria: 'autenticacao',
      evento: 'cliente_logout',
      motivo: 'ok',
      'user.name': user?.name || '',
      'client.address': ip
    },
    { sentryTraceId: locals.sentryTraceId }
  );
  return json({ ok: true });
};
