import { json } from '@sveltejs/kit';
import { checkRateLimit } from '$lib/server/auth';
import {
  MAX_MSG_LEN,
  MAX_STACK_LEN,
  mascararTexto,
  registrarLog,
  reportarErro
} from '$lib/server/glitchtip';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`browser-errors:${ip}`, 10, 60 * 1000)) {
    registrarLog(
      'warn',
      'Rate limit atingido na rota /api/erros',
      {
        categoria: 'seguranca',
        'client.address': ip,
        'url.path': '/api/erros'
      },
      { sentryTraceId: locals.sentryTraceId }
    );
    return json({ error: 'Limite de envios excedido.' }, { status: 429 });
  }

  try {
    const body = await request.json();
    if (!body || typeof body !== 'object') {
      return json({ error: 'Payload inválido.' }, { status: 400 });
    }

    const tipo = mascararTexto(typeof body.tipo === 'string' ? body.tipo : 'BrowserError', 120);
    const mensagem = mascararTexto(
      typeof body.mensagem === 'string' ? body.mensagem : '',
      MAX_MSG_LEN
    );
    const stack = mascararTexto(
      typeof body.stack === 'string' ? body.stack : '',
      MAX_STACK_LEN
    );
    const rota = mascararTexto(typeof body.rota === 'string' ? body.rota : '/', 200);

    if (!mensagem) {
      return json({ error: 'Mensagem de erro obrigatória.' }, { status: 400 });
    }

    reportarErro(mensagem, {
      origem: 'browser',
      metodo: 'CLIENT',
      rota,
      status: 0,
      tipo: tipo || 'BrowserError',
      stack,
      sentryTraceId: locals.sentryTraceId,
      traceId: locals.traceId
    });

    return new Response(null, { status: 204 });
  } catch {
    return json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }
};
