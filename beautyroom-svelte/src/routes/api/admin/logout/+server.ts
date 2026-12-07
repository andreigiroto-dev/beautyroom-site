import { json } from '@sveltejs/kit';
import { destroySession } from '$lib/server/auth';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies }) => {
  await Promise.all([
    destroySession(cookies, 'admin'),
    destroySession(cookies, 'admin_2fa_pending')
  ]);
  return json({ ok: true });
};
