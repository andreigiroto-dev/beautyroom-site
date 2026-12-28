import { json } from '@sveltejs/kit';
import { ObjectId } from 'mongodb';
import { getAuthenticatedAdmin } from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections } from '$lib/server/db';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, cookies, locals }) => {
  try {
    const admin = await getAuthenticatedAdmin(cookies);
    if (!admin) {
      return json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }
    locals.authUser = { id: admin.username, name: admin.username };

    if (!ObjectId.isValid(params.id)) {
      return json({ error: 'ID de cadastro inválido.' }, { status: 400 });
    }

    const oid = new ObjectId(params.id);
    const { photos } = await getCollections();
    const docs = await photos
      .find(
        { recordId: oid },
        { projection: { data: 0 } }
      )
      .sort({ slotIndex: 1 })
      .toArray();

    return json({
      photos: docs.map((p) => {
        const ts = p.updatedAt?.getTime?.() || Date.now();
        return {
          slotIndex: p.slotIndex,
          contentType: p.contentType,
          sizeBytes: p.sizeBytes,
          caption: p.caption || '',
          updatedAt: p.updatedAt?.toISOString?.() || null,
          url: `/api/admin/records/${params.id}/photos/${p.slotIndex}?v=${ts}`
        };
      })
    });
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    return json({ error: 'Erro ao carregar fotos da cliente.' }, { status: 500 });
  }
};
