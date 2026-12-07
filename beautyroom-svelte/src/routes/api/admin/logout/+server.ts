import { json } from '@sveltejs/kit';
import { destroySession } from '$lib/server/auth';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies }) => {
  await destroySession(cookies, 'admin');
  return json({ ok: true });
};
