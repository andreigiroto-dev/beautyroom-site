import { getAuthenticatedClient } from '$lib/server/auth';
import { getCollections } from '$lib/server/db';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, cookies, locals }) => {
  try {
    const user = await getAuthenticatedClient(cookies);
    if (!user) {
      return new Response('Unauthorized', { status: 401 });
    }
    locals.authUser = { id: String(user._id), name: user.name };

    if (!/^\d+$/.test(params.slot)) {
      return new Response('Bad Request', { status: 400 });
    }
    const slotIndex = Number(params.slot);
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 9) {
      return new Response('Bad Request', { status: 400 });
    }

    const { records, photos } = await getCollections();
    const rec = await records.findOne({ phone: user.phone }, { projection: { _id: 1 } });
    if (!rec || !rec._id) {
      return new Response('Not Found', { status: 404 });
    }

    const doc = await photos.findOne({ recordId: rec._id, slotIndex });
    if (!doc || !doc.data) {
      return new Response('Not Found', { status: 404 });
    }

    const rawBytes = doc.data.buffer ? Buffer.from(doc.data.buffer) : Buffer.alloc(0);
    return new Response(new Uint8Array(rawBytes), {
      status: 200,
      headers: {
        'Content-Type': doc.contentType || 'image/jpeg',
        'Content-Length': String(rawBytes.length),
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch {
    return new Response('Internal Server Error', { status: 500 });
  }
};
