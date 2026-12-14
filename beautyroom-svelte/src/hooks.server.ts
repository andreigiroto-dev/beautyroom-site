import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import {
  atualizarUsuarioCorrelacao,
  derivarSentryTraceId,
  deveIgnorarRotaAcesso,
  executarComCorrelacao,
  gerarTraceId,
  iniciarEspelhoAuditoriaMongo,
  instalarEspelhoConsole,
  mascararTexto,
  registrarLog,
  registrarTransacao,
  reportarErro
} from '$lib/server/glitchtip';

// Inicializa espelho de console e sincronização da auditoria MongoDB (no-op sem GLITCHTIP_DSN)
instalarEspelhoConsole();
iniciarEspelhoAuditoriaMongo();

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(self "https://sdk.mercadopago.com")',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://sdk.mercadopago.com https://www.mercadopago.com https://http2.mlstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://api.qrserver.com https://*.mlstatic.com https://*.mercadopago.com; connect-src 'self' https://api.mercadopago.com https://*.mercadopago.com https://*.mercadopago.com.br https://*.mercadolibre.com https://http2.mlstatic.com https://script.google.com https://script.googleusercontent.com; frame-src 'self' blob: https://*.mercadopago.com https://*.mercadopago.com.br https://*.mercadolibre.com https://www.google.com https://maps.google.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests;"
};

function getSafeClientAddress(event: Parameters<Handle>[0]['event']): string {
  try {
    return event.getClientAddress();
  } catch {
    return 'unknown';
  }
}

export const handle: Handle = async ({ event, resolve }) => {
  const incomingId =
    event.request.headers.get('x-correlation-id') || event.request.headers.get('x-request-id');
  const correlatorId = gerarTraceId(incomingId);
  const sentryTraceId = derivarSentryTraceId(correlatorId);

  event.locals.correlatorId = correlatorId;
  event.locals.traceId = correlatorId;
  event.locals.sentryTraceId = sentryTraceId;

  const pathname = event.url.pathname;
  const metodo = event.request.method;
  const rota = event.route?.id || pathname;
  const clientAddr = getSafeClientAddress(event);

  const startEpochSec = Date.now() / 1000;
  const startPerf = performance.now();

  const response = await executarComCorrelacao(
    {
      correlatorId,
      sentryTraceId,
      metodo,
      rota,
      path: pathname,
      clientAddress: clientAddr
    },
    async () => {
      const res = await resolve(event);

      if (event.locals.authUser) {
        atualizarUsuarioCorrelacao(event.locals.authUser);
      }

      for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
        if (!res.headers.has(header)) {
          res.headers.set(header, value);
        }
      }
      res.headers.set('x-correlation-id', correlatorId);
      res.headers.set('x-trace-id', correlatorId);

      const status = res.status;
      const duracaoMs = Math.round((performance.now() - startPerf) * 100) / 100;
      const endEpochSec = startEpochSec + duracaoMs / 1000;

      if (!deveIgnorarRotaAcesso(pathname)) {
        const userAgent = mascararTexto(event.request.headers.get('user-agent') || '', 200);
        const nivel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';

        registrarLog(
          nivel,
          `${metodo} ${pathname} ${status} (${duracaoMs}ms)`,
          {
            categoria: 'acesso',
            'http.request.method': metodo,
            'http.route': rota,
            'url.path': pathname,
            'http.response.status_code': status,
            duracao_ms: duracaoMs,
            'client.address': clientAddr,
            'user_agent.original': userAgent,
            'user.id': event.locals.authUser?.id,
            'user.name': event.locals.authUser?.name
          },
          { correlatorId, sentryTraceId }
        );

        registrarTransacao({
          metodo,
          rota,
          status,
          startTimestampSec: startEpochSec,
          endTimestampSec: endEpochSec,
          correlatorId,
          sentryTraceId
        });

        if (
          status === 429 ||
          ((status === 401 || status === 403) && pathname.startsWith('/api/admin'))
        ) {
          registrarLog(
            'warn',
            `Evento de segurança HTTP ${status} em ${metodo} ${pathname}`,
            {
              categoria: 'seguranca',
              'http.request.method': metodo,
              'http.route': rota,
              'url.path': pathname,
              'http.response.status_code': status,
              'client.address': clientAddr
            },
            { correlatorId, sentryTraceId }
          );
        }
      }

      return res;
    }
  );

  return response;
};

export const handleError: HandleServerError = ({ kind, error, event }) => {
  const status =
    kind === 'framework' || kind === 'validation'
      ? error.status
      : kind === 'app' && typeof (error as { status?: unknown })?.status === 'number'
        ? Number((error as { status?: number }).status)
        : 500;

  if (status === 404) {
    return;
  }

  reportarErro(error, {
    origem: 'server',
    metodo: event.request.method,
    rota: event.route?.id || event.url.pathname,
    status,
    correlatorId: event.locals.correlatorId || event.locals.traceId,
    sentryTraceId: event.locals.sentryTraceId,
    traceId: event.locals.traceId
  });

  return {
    message: 'Ocorreu um erro inesperado. Tente novamente.'
  };
};
