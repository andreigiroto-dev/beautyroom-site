import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSessionTimeout } from './sessionTimer';
import { SESSION_TTL_MS } from './server/auth';

describe('createSessionTimeout (auto-logout 30min)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('usa TTL de sessão de exatamente 30 minutos no servidor', () => {
    expect(SESSION_TTL_MS).toBe(30 * 60 * 1000);
  });

  it('dispara logout automaticamente após exatamente 30 minutos', () => {
    const onExpire = vi.fn();
    const ctrl = createSessionTimeout(onExpire);

    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    ctrl.schedule(expiresAt);

    vi.advanceTimersByTime(29 * 60 * 1000 + 59 * 1000);
    expect(onExpire).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(onExpire).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  it('não dispara se clear() for chamado antes dos 30 minutos (logout manual)', () => {
    const onExpire = vi.fn();
    const ctrl = createSessionTimeout(onExpire);

    ctrl.schedule(new Date(Date.now() + SESSION_TTL_MS).toISOString());
    vi.advanceTimersByTime(10 * 60 * 1000);
    ctrl.clear();

    vi.advanceTimersByTime(30 * 60 * 1000);
    expect(onExpire).not.toHaveBeenCalled();

    ctrl.destroy();
  });

  it('dispara imediatamente se a sessão já estiver vencida', () => {
    const onExpire = vi.fn();
    const ctrl = createSessionTimeout(onExpire);

    ctrl.schedule(new Date(Date.now() - 1000).toISOString());
    expect(onExpire).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });
});
