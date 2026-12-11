import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import os from 'node:os';
import { ObjectId } from 'mongodb';
import { isValidCPF } from '$lib/security';
import { readSecret } from './secrets';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';
export type AttributePrimitive = string | number | boolean | null | undefined;
export type LogAttributes = Record<string, AttributePrimitive>;

export interface RequestCorrelationContext {
  correlatorId: string;
  sentryTraceId: string;
  metodo?: string;
  rota?: string;
  path?: string;
  clientAddress?: string;
  userId?: string;
  userName?: string;
}

export interface ParsedDsn {
  key: string;
  projectId: string;
  host: string;
  storeUrl: string;
  envelopeUrl: string;
  authHeader: string;
}

export interface ErroContexto {
  origem?: string;
  metodo?: string;
  rota?: string;
  status?: number;
  correlatorId?: string;
  traceId?: string;
  sentryTraceId?: string;
  tipo?: string;
  stack?: string;
}

export interface TransacaoContexto {
  metodo: string;
  rota: string;
  status: number;
  startTimestampSec: number;
  endTimestampSec: number;
  correlatorId?: string;
  traceId?: string;
  sentryTraceId?: string;
}

const SERVICE_NAME = 'beautyroom-web';
const SDK_NAME = 'beautyroom-web.node';
const SDK_VERSION = '1.0';
const SERVER_HOSTNAME = os.hostname();

export const MAX_MSG_LEN = 1000;
export const MAX_STACK_LEN = 8000;
export const MAX_ATTR_LEN = 1500;

const MAX_BUFFER_ITEMS = 1000;
const FLUSH_BATCH_SIZE = 100;
const DEFAULT_FLUSH_INTERVAL_MS = 1000; // Real-time: flush a cada 1s (configurável via GLITCHTIP_FLUSH_MS)
const FETCH_TIMEOUT_MS = 3000;

const SEVERITY_MAP: Record<LogLevel, number> = {
  debug: 5,
  info: 9,
  warn: 13,
  error: 17,
  fatal: 21
};

const REALTIME_CATEGORIES = new Set(['autenticacao', 'seguranca', 'auditoria', 'pagamento']);

const SENSITIVE_KEY_RE =
  /(pass(word)?|senha|hash|secret|token|cookie|authorization|cvv|cardnumber|card_number|securitycode|security_code|totp|mp_access)/i;

interface LogQueueItem {
  timestamp: number;
  trace_id: string;
  level: LogLevel;
  severity_number: number;
  body: string;
  attributes: Record<
    string,
    { value: string | number | boolean; type: 'string' | 'integer' | 'double' | 'boolean' }
  >;
}

const correlationStorage = new AsyncLocalStorage<RequestCorrelationContext>();

let logQueue: LogQueueItem[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;
let consoleMirrorInstalled = false;
let inConsoleMirror = false;
let mongoAuditTimer: ReturnType<typeof setInterval> | null = null;
let mongoAuditRunning = false;

function getEnv(name: string): string {
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[
      name
    ]?.trim() || ''
  );
}

function getFlushIntervalMs(): number {
  const raw = getEnv('GLITCHTIP_FLUSH_MS');
  if (!raw) return DEFAULT_FLUSH_INTERVAL_MS;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_FLUSH_INTERVAL_MS;
  return Math.min(10_000, Math.max(250, Math.round(n)));
}

/**
 * Executa a requisição dentro de um contexto AsyncLocalStorage para propagação automática
 * do correlator_id e trace_id em todos os logs, console.warn/error, erros e transações.
 */
export function executarComCorrelacao<T>(
  ctx: RequestCorrelationContext,
  fn: () => T
): T {
  return correlationStorage.run(ctx, fn);
}

export function obterContextoCorrelacao(): RequestCorrelationContext | undefined {
  return correlationStorage.getStore();
}

export function atualizarUsuarioCorrelacao(user: { id?: string; name?: string }): void {
  const store = correlationStorage.getStore();
  if (!store) return;
  if (user.id) store.userId = user.id;
  if (user.name) store.userName = user.name;
}

/**
 * Lê e valida o DSN do GlitchTip (Docker Secret glitchtip_dsn -> env GLITCHTIP_DSN).
 * Aceita apenas https://<chave>@<host>/<idNumerico>. Caso contrário retorna null (no-op).
 */
export function obterDsnConfig(): ParsedDsn | null {
  const raw = readSecret('glitchtip_dsn', 'GLITCHTIP_DSN');
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.username || parsed.username.length < 4) return null;
    const match = parsed.pathname.match(/^\/(\d+)\/?$/);
    if (!match) return null;

    const projectId = match[1];
    const key = decodeURIComponent(parsed.username);
    const origin = `https://${parsed.host}`;

    return {
      key,
      projectId,
      host: parsed.host,
      storeUrl: `${origin}/api/${projectId}/store/`,
      envelopeUrl: `${origin}/api/${projectId}/envelope/`,
      authHeader: `Sentry sentry_version=7, sentry_key=${key}, sentry_client=${SERVICE_NAME}/${SDK_VERSION}`
    };
  } catch {
    return null;
  }
}

export function getEnvironmentName(): string {
  return getEnv('NODE_ENV') || 'production';
}

export function getReleaseName(): string {
  return getEnv('APP_RELEASE');
}

export function getTracesSampleRate(): number {
  const raw = getEnv('GLITCHTIP_TRACES_RATE');
  if (!raw) return 1;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.min(1, Math.max(0, n));
}

/**
 * Máscara obrigatória de dados pessoais (LGPD):
 * - e-mails -> [e-mail]
 * - tokens (Bearer, APP_USR-/TEST-, hex 32+ chars) -> [token]
 * - CPF -> [documento]
 * - telefones BR -> [telefone]
 */
export function mascararTexto(texto: unknown, maxLen = MAX_MSG_LEN): string {
  if (texto === null || texto === undefined) return '';
  let out = typeof texto === 'string' ? texto : String(texto);

  // 1. E-mails
  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[e-mail]');

  // 2. Tokens (Bearer, credenciais MP e sequências hex de 32+ caracteres)
  out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [token]');
  out = out.replace(/\b(?:APP_USR|TEST)-[A-Za-z0-9-]{12,}/g, '[token]');
  out = out.replace(/\b[a-fA-F0-9]{32,}\b/g, '[token]');

  // 3. CPF formatado (123.456.789-01 ou 123.456.78901 / 123456789-01)
  out = out.replace(/(?<!\d)\d{3}\.\d{3}\.\d{3}-?\d{2}(?!\d)/g, '[documento]');
  out = out.replace(/(?<!\d)\d{9}-\d{2}(?!\d)/g, '[documento]');

  // 4. Telefones BR formatados (+55 (11) 98765-4321, (11) 98765-4321, 11 98765-4321, etc.)
  out = out.replace(
    /(?<!\d)(?:\+?55[\s.-]*)?(?:\(\d{2}\)\s*|\d{2}[\s.-]+)9?\d{4}[\s.-]\d{4}(?!\d)/g,
    '[telefone]'
  );

  // 5. Sequências numéricas puras de 11 dígitos (distingue CPF válido vs celular BR com DDD + 9)
  out = out.replace(/(?<!\d)(\d{11})(?!\d)/g, (match) => {
    const ddd = Number(match.slice(0, 2));
    const isMobilePattern = ddd >= 11 && ddd <= 99 && match[2] === '9';
    if (isMobilePattern && !isValidCPF(match)) {
      return '[telefone]';
    }
    return '[documento]';
  });

  // 6. Sequências numéricas puras de 10 dígitos com DDD BR válido (fixo)
  out = out.replace(/(?<!\d)([1-9]\d[2-5]\d{7})(?!\d)/g, '[telefone]');

  // Remove caracteres de controle (preserva quebra de linha/tab para stack traces)
  out = out.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  if (out.length > maxLen) {
    return out.slice(0, maxLen);
  }
  return out;
}

export function gerarTraceId(headerRequestId?: string | null): string {
  if (headerRequestId && /^[a-zA-Z0-9._-]{8,128}$/.test(headerRequestId.trim())) {
    return headerRequestId.trim();
  }
  return crypto.randomUUID();
}

export function derivarSentryTraceId(traceId: string): string {
  return crypto.createHash('sha256').update(traceId).digest('hex').slice(0, 32);
}

export function gerarSpanId(): string {
  return crypto.randomBytes(8).toString('hex');
}

export function deveIgnorarRotaAcesso(pathname: string): boolean {
  if (!pathname) return true;
  if (pathname.startsWith('/_app/')) return true;
  if (pathname === '/api/health' || pathname.startsWith('/api/health/')) return true;
  const lastSegment = pathname.split('/').pop() || '';
  if (/\.[a-zA-Z0-9]{1,8}$/.test(lastSegment)) return true;
  return false;
}

export function mapearStatusTransacao(status: number): string {
  if (status < 400) return 'ok';
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'permission_denied';
  if (status === 404) return 'not_found';
  if (status === 429) return 'resource_exhausted';
  if (status >= 400 && status < 500) return 'invalid_argument';
  return 'internal_error';
}

function formatarAtributos(
  atributos: LogAttributes = {},
  correlatorId?: string
): Record<
  string,
  { value: string | number | boolean; type: 'string' | 'integer' | 'double' | 'boolean' }
> {
  const active = correlationStorage.getStore();
  const resolvedCorrelator = correlatorId || active?.correlatorId;

  const result: Record<
    string,
    { value: string | number | boolean; type: 'string' | 'integer' | 'double' | 'boolean' }
  > = {
    'sentry.environment': { value: getEnvironmentName(), type: 'string' },
    'service.name': { value: SERVICE_NAME, type: 'string' },
    'server.address': { value: SERVER_HOSTNAME, type: 'string' }
  };

  const release = getReleaseName();
  if (release) {
    result['sentry.release'] = { value: mascararTexto(release, 120), type: 'string' };
  }

  if (resolvedCorrelator) {
    result['correlator_id'] = { value: mascararTexto(resolvedCorrelator, 128), type: 'string' };
  }
  if (active?.rota && atributos['http.route'] === undefined) {
    result['http.route'] = { value: mascararTexto(active.rota, 200), type: 'string' };
  }
  if (active?.metodo && atributos['http.request.method'] === undefined) {
    result['http.request.method'] = { value: mascararTexto(active.metodo, 16), type: 'string' };
  }
  if (active?.clientAddress && atributos['client.address'] === undefined) {
    result['client.address'] = { value: mascararTexto(active.clientAddress, 64), type: 'string' };
  }
  if (active?.userId && atributos['user.id'] === undefined) {
    result['user.id'] = { value: mascararTexto(active.userId, 120), type: 'string' };
  }
  if (active?.userName && atributos['user.name'] === undefined) {
    result['user.name'] = { value: mascararTexto(active.userName, 120), type: 'string' };
  }

  for (const [key, rawVal] of Object.entries(atributos)) {
    if (rawVal === null || rawVal === undefined) continue;
    if (SENSITIVE_KEY_RE.test(key)) continue;

    if (typeof rawVal === 'boolean') {
      result[key] = { value: rawVal, type: 'boolean' };
    } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      result[key] = {
        value: rawVal,
        type: Number.isInteger(rawVal) ? 'integer' : 'double'
      };
    } else {
      result[key] = {
        value: mascararTexto(String(rawVal), MAX_ATTR_LEN),
        type: 'string'
      };
    }
  }

  return result;
}

function sendFireAndForget(
  url: string,
  authHeader: string,
  contentType: string,
  body: string
): void {
  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
        : undefined;

    void fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        'X-Sentry-Auth': authHeader
      },
      body,
      signal
    }).catch(() => {
      // Dispara e esquece: nunca quebra nem atrasa a aplicação
    });
  } catch {
    // Silencioso por design
  }
}

/**
 * 3. Reporta erros na aba Issues (POST /api/<id>/store/), correlacionado via correlator_id e trace_id.
 */
export function reportarErro(erro: unknown, ctx: ErroContexto = {}): void {
  const dsn = obterDsnConfig();
  if (!dsn) return;

  const active = correlationStorage.getStore();
  const correlatorId = ctx.correlatorId || ctx.traceId || active?.correlatorId || crypto.randomUUID();
  const traceIdHex = ctx.sentryTraceId || active?.sentryTraceId || derivarSentryTraceId(correlatorId);

  const errObj = erro instanceof Error ? erro : null;
  const errType = mascararTexto(
    ctx.tipo || (errObj ? errObj.name : 'Error') || 'Error',
    120
  );
  const errValue = mascararTexto(
    errObj ? errObj.message : typeof erro === 'string' ? erro : JSON.stringify(erro || 'Erro desconhecido'),
    MAX_MSG_LEN
  );
  const stack = mascararTexto(ctx.stack ?? errObj?.stack ?? '', MAX_STACK_LEN);

  const release = getReleaseName();
  const payload: Record<string, unknown> = {
    event_id: crypto.randomUUID().replace(/-/g, ''),
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    environment: getEnvironmentName(),
    server_name: SERVER_HOSTNAME,
    transaction: mascararTexto(ctx.rota || active?.rota || 'unknown', 200),
    exception: {
      values: [
        {
          type: errType,
          value: errValue
        }
      ]
    },
    tags: {
      origem: mascararTexto(ctx.origem || 'server', 40),
      metodo: mascararTexto(ctx.metodo || active?.metodo || 'UNKNOWN', 16),
      status: String(ctx.status ?? 500),
      correlator_id: mascararTexto(correlatorId, 128)
    },
    extra: {
      correlator_id: mascararTexto(correlatorId, 128),
      stack
    },
    contexts: {
      trace: {
        trace_id: traceIdHex,
        span_id: gerarSpanId()
      }
    }
  };

  if (release) {
    payload.release = mascararTexto(release, 120);
  }

  sendFireAndForget(dsn.storeUrl, dsn.authHeader, 'application/json', JSON.stringify(payload));
}

function garantirFlushTimer(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    flushLogs();
  }, getFlushIntervalMs());
  if (typeof flushTimer.unref === 'function') {
    flushTimer.unref();
  }
}

/**
 * Envia os logs em buffer (em lotes de no máximo 100 itens por envelope NDJSON).
 */
export function flushLogs(): void {
  if (logQueue.length === 0) return;

  const dsn = obterDsnConfig();
  if (!dsn) {
    logQueue = [];
    return;
  }

  while (logQueue.length > 0) {
    const batch = logQueue.splice(0, FLUSH_BATCH_SIZE);
    const envelopeHeader = JSON.stringify({
      sent_at: new Date().toISOString(),
      sdk: { name: SDK_NAME, version: SDK_VERSION }
    });
    const itemHeader = JSON.stringify({
      type: 'log',
      item_count: batch.length,
      content_type: 'application/vnd.sentry.items.log+json'
    });
    const itemPayload = JSON.stringify({ items: batch });
    const ndjson = `${envelopeHeader}\n${itemHeader}\n${itemPayload}`;

    sendFireAndForget(
      dsn.envelopeUrl,
      dsn.authHeader,
      'application/x-sentry-envelope',
      ndjson
    );
  }
}

/**
 * 4. Registra logs estruturados na aba Logs com correlator_id visível no corpo ([cid=...])
 * e flush real-time (1s ou imediato em eventos críticos / lote de 100).
 */
export function registrarLog(
  nivel: LogLevel,
  corpo: string,
  atributos: LogAttributes = {},
  opcoes: {
    correlatorId?: string;
    traceId?: string;
    sentryTraceId?: string;
    quando?: Date | number;
    flushImediato?: boolean;
  } = {}
): void {
  const dsn = obterDsnConfig();
  if (!dsn) return;

  if (logQueue.length >= MAX_BUFFER_ITEMS) {
    return;
  }

  const active = correlationStorage.getStore();
  const correlatorId = opcoes.correlatorId || opcoes.traceId || active?.correlatorId || '';
  const traceIdHex =
    opcoes.sentryTraceId ||
    (opcoes.correlatorId
      ? derivarSentryTraceId(opcoes.correlatorId)
      : opcoes.traceId
        ? derivarSentryTraceId(opcoes.traceId)
        : active?.sentryTraceId || derivarSentryTraceId(crypto.randomUUID()));

  const whenMs =
    opcoes.quando instanceof Date
      ? opcoes.quando.getTime()
      : typeof opcoes.quando === 'number'
        ? opcoes.quando
        : Date.now();

  const cat = typeof atributos.categoria === 'string' ? atributos.categoria : '';
  const prefix = correlatorId ? `[cid=${correlatorId}] ` : '';
  const catTag = cat ? `[${cat}] ` : '';
  const maskedBody = mascararTexto(`${prefix}${catTag}${corpo}`, MAX_MSG_LEN);

  logQueue.push({
    timestamp: whenMs / 1000,
    trace_id: traceIdHex,
    level: nivel,
    severity_number: SEVERITY_MAP[nivel] ?? 9,
    body: maskedBody,
    attributes: formatarAtributos(atributos, correlatorId || undefined)
  });

  const isRealtimeCritical =
    opcoes.flushImediato === true ||
    nivel === 'warn' ||
    nivel === 'error' ||
    nivel === 'fatal' ||
    REALTIME_CATEGORIES.has(cat);

  if (logQueue.length >= FLUSH_BATCH_SIZE || isRealtimeCritical) {
    flushLogs();
  } else {
    garantirFlushTimer();
  }
}

/**
 * 5. Envia transação de desempenho na aba Performance (POST /api/<id>/envelope/).
 */
export function registrarTransacao(ctx: TransacaoContexto): void {
  const dsn = obterDsnConfig();
  if (!dsn) return;

  const rate = getTracesSampleRate();
  if (rate <= 0 || (rate < 1 && Math.random() > rate)) return;

  const active = correlationStorage.getStore();
  const correlatorId = ctx.correlatorId || ctx.traceId || active?.correlatorId || crypto.randomUUID();
  const traceIdHex = ctx.sentryTraceId || active?.sentryTraceId || derivarSentryTraceId(correlatorId);

  const release = getReleaseName();
  const txPayload: Record<string, unknown> = {
    event_id: crypto.randomUUID().replace(/-/g, ''),
    type: 'transaction',
    transaction: mascararTexto(`${ctx.metodo.toUpperCase()} ${ctx.rota}`, 200),
    transaction_info: { source: 'route' },
    start_timestamp: ctx.startTimestampSec,
    timestamp: ctx.endTimestampSec,
    platform: 'node',
    environment: getEnvironmentName(),
    tags: {
      correlator_id: mascararTexto(correlatorId, 128)
    },
    contexts: {
      trace: {
        trace_id: traceIdHex,
        span_id: gerarSpanId(),
        op: 'http.server',
        status: mapearStatusTransacao(ctx.status)
      }
    },
    spans: []
  };

  if (release) {
    txPayload.release = mascararTexto(release, 120);
  }

  const ndjson = `${JSON.stringify({ sent_at: new Date().toISOString() })}\n${JSON.stringify({ type: 'transaction' })}\n${JSON.stringify(txPayload)}`;

  sendFireAndForget(
    dsn.envelopeUrl,
    dsn.authHeader,
    'application/x-sentry-envelope',
    ndjson
  );
}

/**
 * Espelha console.error e console.warn para categoria=console mantendo a saída original
 * e herdando automaticamente o correlator_id via AsyncLocalStorage.
 */
export function instalarEspelhoConsole(): void {
  if (consoleMirrorInstalled) return;
  consoleMirrorInstalled = true;

  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);

  const formatArgs = (args: unknown[]) =>
    args
      .map((a) => {
        if (a instanceof Error) return `${a.name}: ${a.message}`;
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })
      .join(' ');

  console.error = (...args: unknown[]) => {
    origError(...args);
    if (inConsoleMirror) return;
    inConsoleMirror = true;
    try {
      registrarLog('error', formatArgs(args), { categoria: 'console' });
    } finally {
      inConsoleMirror = false;
    }
  };

  console.warn = (...args: unknown[]) => {
    origWarn(...args);
    if (inConsoleMirror) return;
    inConsoleMirror = true;
    try {
      registrarLog('warn', formatArgs(args), { categoria: 'console' });
    } finally {
      inConsoleMirror = false;
    }
  };
}

/**
 * Espelha a coleção de auditoria point_ledger do MongoDB para Logs (categoria=auditoria)
 * a cada 30s em lotes de 200, usando cursor salvo na coleção meta (primeira execução: últimos 7 dias).
 */
export function iniciarEspelhoAuditoriaMongo(): void {
  if (mongoAuditTimer) return;
  if (!obterDsnConfig()) return;

  const CURSOR_ID = 'glitchtip_point_ledger_cursor';
  const BATCH_SIZE = 200;
  const POLL_MS = 30_000;

  const executarCiclo = async () => {
    if (mongoAuditRunning || !obterDsnConfig()) return;
    mongoAuditRunning = true;
    try {
      const { getDb } = await import('./db');
      const db = await getDb();
      const metaCol = db.collection<{ _id: string; lastId: ObjectId; updatedAt: Date }>('meta');
      const ledgerCol = db.collection<{
        _id: ObjectId;
        userId: ObjectId;
        type: string;
        delta: number;
        balanceAfter: number;
        serviceName: string;
        note?: string;
        createdAt: Date;
        createdBy: string;
      }>('point_ledger');

      const cursorDoc = await metaCol.findOne({ _id: CURSOR_ID });
      const query: Record<string, unknown> = cursorDoc?.lastId
        ? { _id: { $gt: cursorDoc.lastId } }
        : { createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } };

      const docs = await ledgerCol.find(query).sort({ _id: 1 }).limit(BATCH_SIZE).toArray();
      if (docs.length === 0) return;

      for (const doc of docs) {
        const detalhes = mascararTexto(
          JSON.stringify({
            tipo: doc.type,
            delta: doc.delta,
            saldoApos: doc.balanceAfter,
            servico: doc.serviceName,
            obs: doc.note || ''
          }),
          MAX_ATTR_LEN
        );

        registrarLog(
          'info',
          `Auditoria fidelidade (${doc.type}): ${doc.serviceName} (${doc.delta > 0 ? '+' : ''}${doc.delta} pts)`,
          {
            categoria: 'auditoria',
            acao: `fidelidade.${doc.type}`,
            ator: doc.createdBy || 'admin',
            alvo: String(doc.userId),
            detalhes
          },
          { correlatorId: `ledger-${String(doc._id)}`, quando: doc.createdAt }
        );
      }

      const lastId = docs[docs.length - 1]._id;
      await metaCol.updateOne(
        { _id: CURSOR_ID },
        { $set: { lastId, updatedAt: new Date() } },
        { upsert: true }
      );
    } catch {
      // Silencioso se o Mongo não estiver disponível
    } finally {
      mongoAuditRunning = false;
    }
  };

  mongoAuditTimer = setInterval(() => {
    void executarCiclo();
  }, POLL_MS);
  if (typeof mongoAuditTimer.unref === 'function') {
    mongoAuditTimer.unref();
  }
  const initialTimer = setTimeout(() => {
    void executarCiclo();
  }, 5000);
  if (typeof initialTimer.unref === 'function') {
    initialTimer.unref();
  }
}

/**
 * Helper exclusivo para isolamento em testes unitários.
 */
export function _resetGlitchTipParaTestes(): void {
  logQueue = [];
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
}
