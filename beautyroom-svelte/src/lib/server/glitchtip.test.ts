import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetGlitchTipParaTestes,
  derivarSentryTraceId,
  deveIgnorarRotaAcesso,
  executarComCorrelacao,
  flushLogs,
  mapearStatusTransacao,
  mascararTexto,
  obterDsnConfig,
  registrarLog,
  registrarTransacao,
  reportarErro
} from './glitchtip';

const FAKE_DSN = 'https://a1b2c3d4e5f6g7h8@gtip.jnrtec.com.br/42';

describe('GlitchTip Observabilidade', () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

  beforeEach(() => {
    _resetGlitchTipParaTestes();
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    _resetGlitchTipParaTestes();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('valida corretamente o formato do DSN (aceita só https com chave e id numérico)', () => {
    vi.stubEnv('GLITCHTIP_DSN', '');
    expect(obterDsnConfig()).toBeNull();

    vi.stubEnv('GLITCHTIP_DSN', 'http://chave@gtip.jnrtec.com.br/42');
    expect(obterDsnConfig()).toBeNull();

    vi.stubEnv('GLITCHTIP_DSN', 'https://gtip.jnrtec.com.br/42');
    expect(obterDsnConfig()).toBeNull();

    vi.stubEnv('GLITCHTIP_DSN', 'https://chave@gtip.jnrtec.com.br/abc');
    expect(obterDsnConfig()).toBeNull();

    vi.stubEnv('GLITCHTIP_DSN', FAKE_DSN);
    const parsed = obterDsnConfig();
    expect(parsed).not.toBeNull();
    expect(parsed?.storeUrl).toBe('https://gtip.jnrtec.com.br/api/42/store/');
    expect(parsed?.envelopeUrl).toBe('https://gtip.jnrtec.com.br/api/42/envelope/');
    expect(parsed?.authHeader).toContain('sentry_key=a1b2c3d4e5f6g7h8');
  });

  it('mascara e-mail, CPF, telefone BR e token hex 32+ (LGPD)', () => {
    const entrada =
      'Cliente maria.silva@exemplo.com.br CPF 529.982.247-25 tel (11) 98481-4153 cel 11987654321 token deadbeef0123456789abcdef0123456789abcdef';
    const saida = mascararTexto(entrada);

    expect(saida).not.toContain('maria.silva@exemplo.com.br');
    expect(saida).not.toContain('529.982.247-25');
    expect(saida).not.toContain('98481-4153');
    expect(saida).not.toContain('11987654321');
    expect(saida).not.toContain('deadbeef0123456789abcdef0123456789abcdef');

    expect(saida).toContain('[e-mail]');
    expect(saida).toContain('[documento]');
    expect(saida).toContain('[telefone]');
    expect(saida).toContain('[token]');
  });

  it('envia 100 logs em 1 único envelope NDJSON com trace_id de 32 hex e corpo mascarado', () => {
    vi.stubEnv('GLITCHTIP_DSN', FAKE_DSN);
    vi.stubEnv('APP_RELEASE', 'sha-test-123');

    const traceId = 'req-correlacao-001';
    const expectedTraceHex = derivarSentryTraceId(traceId);
    expect(expectedTraceHex).toMatch(/^[a-f0-9]{32}$/);

    for (let i = 0; i < 100; i++) {
      registrarLog(
        'info',
        `Acesso #${i} cliente@teste.com CPF 123.456.789-01`,
        {
          categoria: 'acesso',
          indice: i,
          ativo: true,
          duracao_ms: 1.25,
          password: 'nao-deve-ir'
        },
        { traceId }
      );
    }

    // Ao atingir 100 itens, o flush ocorre automaticamente em 1 único POST
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://gtip.jnrtec.com.br/api/42/envelope/');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/x-sentry-envelope');
    expect(init.headers['X-Sentry-Auth']).toContain('sentry_key=a1b2c3d4e5f6g7h8');

    const lines = String(init.body).split('\n');
    expect(lines).toHaveLength(3);

    const envHeader = JSON.parse(lines[0]);
    const itemHeader = JSON.parse(lines[1]);
    const payload = JSON.parse(lines[2]);

    expect(envHeader.sdk.name).toBe('beautyroom-web.node');
    expect(itemHeader.type).toBe('log');
    expect(itemHeader.item_count).toBe(100);
    expect(itemHeader.content_type).toBe('application/vnd.sentry.items.log+json');
    expect(payload.items).toHaveLength(100);

    const first = payload.items[0];
    expect(first.trace_id).toBe(expectedTraceHex);
    expect(first.level).toBe('info');
    expect(first.severity_number).toBe(9);
    expect(first.body).toContain(`[cid=${traceId}]`);
    expect(first.body).toContain('[acesso]');
    expect(first.body).toContain('[e-mail]');
    expect(first.body).toContain('[documento]');
    expect(first.body).not.toContain('cliente@teste.com');
    expect(first.attributes.correlator_id).toEqual({ value: traceId, type: 'string' });
    expect(first.attributes.categoria).toEqual({ value: 'acesso', type: 'string' });
    expect(first.attributes.indice).toEqual({ value: 0, type: 'integer' });
    expect(first.attributes.duracao_ms).toEqual({ value: 1.25, type: 'double' });
    expect(first.attributes.ativo).toEqual({ value: true, type: 'boolean' });
    expect(first.attributes['sentry.release']).toEqual({ value: 'sha-test-123', type: 'string' });
    expect(first.attributes.password).toBeUndefined();
  });

  it('opera em modo no-op sem GLITCHTIP_DSN (nenhuma chamada de rede)', () => {
    vi.stubEnv('GLITCHTIP_DSN', '');

    reportarErro(new Error('Erro local de teste'), { rota: '/teste' });
    registrarLog('warn', 'Log sem DSN', { categoria: 'autenticacao' });
    registrarTransacao({
      metodo: 'GET',
      rota: '/',
      status: 200,
      startTimestampSec: 1000,
      endTimestampSec: 1000.01
    });
    flushLogs();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('envia transação de performance e erros no formato esperado pelo GlitchTip', () => {
    vi.stubEnv('GLITCHTIP_DSN', FAKE_DSN);
    vi.stubEnv('APP_RELEASE', 'abc999');
    vi.stubEnv('GLITCHTIP_TRACES_RATE', '1');

    const traceHex = derivarSentryTraceId('tx-12345678');

    reportarErro(new Error('Falha ao cobrar cliente@mail.com'), {
      origem: 'server',
      metodo: 'POST',
      rota: '/api/process_payment',
      status: 500,
      sentryTraceId: traceHex
    });

    registrarTransacao({
      metodo: 'GET',
      rota: '/comprovante/[id]',
      status: 200,
      startTimestampSec: 1700000000.1,
      endTimestampSec: 1700000000.15,
      sentryTraceId: traceHex
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [storeUrl, storeInit] = fetchMock.mock.calls[0];
    expect(storeUrl).toBe('https://gtip.jnrtec.com.br/api/42/store/');
    const errPayload = JSON.parse(String(storeInit.body));
    expect(errPayload.exception.values[0].value).toContain('[e-mail]');
    expect(errPayload.contexts.trace.trace_id).toBe(traceHex);
    expect(errPayload.release).toBe('abc999');

    const [txUrl, txInit] = fetchMock.mock.calls[1];
    expect(txUrl).toBe('https://gtip.jnrtec.com.br/api/42/envelope/');
    const txLines = String(txInit.body).split('\n');
    expect(JSON.parse(txLines[1]).type).toBe('transaction');
    const txBody = JSON.parse(txLines[2]);
    expect(txBody.transaction).toBe('GET /comprovante/[id]');
    expect(txBody.contexts.trace.status).toBe('ok');
    expect(txBody.contexts.trace.trace_id).toBe(traceHex);
    expect(txBody.release).toBe('abc999');
  });

  it('ignora rotas estáticas/health e mapeia status HTTP corretamente', () => {
    expect(deveIgnorarRotaAcesso('/_app/immutable/entry/start.js')).toBe(true);
    expect(deveIgnorarRotaAcesso('/assets/img/banner.jpg')).toBe(true);
    expect(deveIgnorarRotaAcesso('/api/health')).toBe(true);
    expect(deveIgnorarRotaAcesso('/conta')).toBe(false);
    expect(deveIgnorarRotaAcesso('/api/admin/login')).toBe(false);

    expect(mapearStatusTransacao(200)).toBe('ok');
    expect(mapearStatusTransacao(401)).toBe('unauthenticated');
    expect(mapearStatusTransacao(403)).toBe('permission_denied');
    expect(mapearStatusTransacao(404)).toBe('not_found');
    expect(mapearStatusTransacao(429)).toBe('resource_exhausted');
    expect(mapearStatusTransacao(400)).toBe('invalid_argument');
    expect(mapearStatusTransacao(500)).toBe('internal_error');
  });

  it('propaga correlator_id automaticamente via AsyncLocalStorage e faz flush imediato em eventos críticos', () => {
    vi.stubEnv('GLITCHTIP_DSN', FAKE_DSN);

    const cid = 'cid-fluxo-pagamento-999';
    const traceHex = derivarSentryTraceId(cid);

    executarComCorrelacao(
      {
        correlatorId: cid,
        sentryTraceId: traceHex,
        metodo: 'POST',
        rota: '/api/process_payment',
        clientAddress: '187.56.10.252'
      },
      () => {
        // Categoria 'pagamento' dispara flush imediato (real-time) sem esperar timer
        registrarLog('info', 'Pagamento iniciado', { categoria: 'pagamento', valor: 42 });
      }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse(String(init.body).split('\n')[2]);
    const item = payload.items[0];
    expect(item.trace_id).toBe(traceHex);
    expect(item.body).toContain(`[cid=${cid}]`);
    expect(item.body).toContain('[pagamento]');
    expect(item.attributes.correlator_id).toEqual({ value: cid, type: 'string' });
    expect(item.attributes['http.route']).toEqual({ value: '/api/process_payment', type: 'string' });
    expect(item.attributes['client.address']).toEqual({ value: '187.56.10.252', type: 'string' });
  });
});
