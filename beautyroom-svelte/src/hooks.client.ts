import type { HandleClientError } from '@sveltejs/kit/hooks';

const MAX_REPORTS_PER_TAB = 5;
let sentCount = 0;

function enviarErroNavegador(payload: {
  tipo: string;
  mensagem: string;
  stack: string;
  rota: string;
}): void {
  if (typeof window === 'undefined' || sentCount >= MAX_REPORTS_PER_TAB) return;
  sentCount += 1;

  try {
    const clientCorrelator =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `cli-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    void fetch('/api/erros', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-correlation-id': clientCorrelator
      },
      keepalive: true,
      body: JSON.stringify({
        tipo: String(payload.tipo || 'Error').slice(0, 120),
        mensagem: String(payload.mensagem || 'Erro no navegador').slice(0, 1000),
        stack: String(payload.stack || '').slice(0, 8000),
        rota: String(payload.rota || window.location.pathname).slice(0, 200)
      })
    }).catch(() => {});
  } catch {
    // Nunca quebra a experiência do usuário
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (ev: ErrorEvent) => {
    const err = ev.error instanceof Error ? ev.error : null;
    enviarErroNavegador({
      tipo: err?.name || 'WindowError',
      mensagem: err?.message || ev.message || 'Erro de script no navegador',
      stack: err?.stack || `${ev.filename || ''}:${ev.lineno || 0}:${ev.colno || 0}`,
      rota: window.location.pathname
    });
  });

  window.addEventListener('unhandledrejection', (ev: PromiseRejectionEvent) => {
    const reason = ev.reason;
    const err = reason instanceof Error ? reason : null;
    enviarErroNavegador({
      tipo: err?.name || 'UnhandledRejection',
      mensagem: err?.message || (typeof reason === 'string' ? reason : 'Promise rejeitada sem tratamento'),
      stack: err?.stack || '',
      rota: window.location.pathname
    });
  });
}

export const handleError: HandleClientError = ({ kind, error }) => {
  const status =
    kind === 'framework'
      ? error.status
      : kind === 'app' && typeof (error as { status?: unknown })?.status === 'number'
        ? Number((error as { status?: number }).status)
        : 500;

  if (status === 404) {
    return;
  }

  const err = error instanceof Error ? error : null;
  enviarErroNavegador({
    tipo: err?.name || 'ClientError',
    mensagem:
      err?.message ||
      (typeof (error as { message?: unknown })?.message === 'string'
        ? String((error as { message?: string }).message)
        : String(error || 'Erro de navegação')),
    stack: err?.stack || '',
    rota: typeof window !== 'undefined' ? window.location.pathname : '/'
  });

  return {
    message: 'Ocorreu um erro inesperado. Tente recarregar a página.'
  };
};
