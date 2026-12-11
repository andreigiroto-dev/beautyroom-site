import { json } from '@sveltejs/kit';
import { destroySession, getAuthenticatedAdmin } from '$lib/server/auth';
import { registrarLog } from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies, locals, getClientAddress }) => {
  const ip = getClientAddress();
  const admin = await getAuthenticatedAdmin(cookies).catch(() => null);
  await Promise.all([
    destroySession(cookies, 'admin'),
    destroySession(cookies, 'admin_2fa_pending')
  ]);
  registrarLog(
    'info',
    'Logout administrativo realizado',
    {
      categoria: 'autenticacao',
      evento: 'admin_logout',
      motivo: 'ok',
      'user.name': admin?.username || '',
      'client.address': ip
    },
    { sentryTraceId: locals.sentryTraceId }
  );
  return json({ ok: true });
};
