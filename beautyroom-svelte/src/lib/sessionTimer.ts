export interface SessionTimeoutController {
  schedule: (expiresAtIso: string | null | undefined) => void;
  clear: () => void;
  destroy: () => void;
}

/**
 * Timer silencioso de expiração de sessão (sem exibição visual).
 * Garante logout automático após o vencimento da sessão, inclusive
 * quando a aba do navegador fica em segundo plano ou o aparelho hiberna.
 */
export function createSessionTimeout(
  onExpire: () => void | Promise<void>
): SessionTimeoutController {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let expiresAtMs = 0;
  let fired = false;

  function clearTimerOnly() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function triggerExpire() {
    if (fired) return;
    fired = true;
    clearTimerOnly();
    expiresAtMs = 0;
    void onExpire();
  }

  function clear() {
    clearTimerOnly();
    expiresAtMs = 0;
    fired = false;
  }

  function checkNow() {
    if (!expiresAtMs || fired) return;
    if (Date.now() >= expiresAtMs) {
      triggerExpire();
    }
  }

  function handleVisibilityChange() {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      checkNow();
    }
  }

  function handleFocus() {
    checkNow();
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
  }

  function schedule(expiresAtIso: string | null | undefined) {
    clear();
    if (!expiresAtIso) return;
    const parsed = Date.parse(expiresAtIso);
    if (!Number.isFinite(parsed)) return;

    expiresAtMs = parsed;
    const remainingMs = parsed - Date.now();
    if (remainingMs <= 0) {
      triggerExpire();
      return;
    }

    timerId = setTimeout(() => {
      triggerExpire();
    }, remainingMs);
  }

  function destroy() {
    clear();
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    }
  }

  return { schedule, clear, destroy };
}
