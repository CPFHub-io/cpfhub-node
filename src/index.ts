/**
 * @cpfhub/sdk: official Node.js / TypeScript client for the CPFHub.io API.
 *
 * Zero dependencies (native fetch). Base URL https://api.cpfhub.io, auth header `x-api-key`.
 * Docs: https://www.cpfhub.io/documentacao
 */

export const VERSION = '2.0.0';
export const DEFAULT_BASE_URL = 'https://api.cpfhub.io';
/** Default timeout for GET /cpf/{cpf}, bulk and quota calls (ms). */
export const DEFAULT_TIMEOUT_MS = 30_000;
/** Default timeout for POST /cpf/realtime (ms). Receita Federal answers in about 1 s, but can take longer. */
export const DEFAULT_REALTIME_TIMEOUT_MS = 60_000;
/** Maximum number of CPFs per POST /cpf/bulk request. */
export const MAX_BULK_CPFS = 10_000;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CPFHubOptions {
  /** Your API key from https://app.cpfhub.io */
  apiKey: string;
  /** Override the API base URL (default https://api.cpfhub.io). */
  baseUrl?: string;
  /** Timeout for simple lookup, bulk and quota calls, in ms (default 30000). */
  timeoutMs?: number;
  /** Timeout for the real-time Receita Federal lookup, in ms (default 60000, minimum recommended 60000). */
  realtimeTimeoutMs?: number;
  /** Custom fetch implementation (tests, proxies). Defaults to globalThis.fetch. */
  fetch?: typeof fetch;
}

export interface RequestOptions {
  /** Abort the request from the outside. */
  signal?: AbortSignal;
  /** Per-call timeout override, in ms. */
  timeoutMs?: number;
}

/** Result of the Consulta Simples (GET /cpf/{cpf}). */
export interface Person {
  /** 11 digits, no mask. */
  cpf: string;
  name: string;
  nameUpper: string;
  /** `M`, `F` or null when not available. */
  gender: 'M' | 'F' | null;
  /** DD/MM/AAAA, or null when not available. */
  birthDate: string | null;
  day: number | null;
  month: number | null;
  year: number | null;
  /** Present when the birth date is not available. */
  birthDateWarning?: 'birth_date_unavailable';
}

export type Situation =
  | 'REGULAR'
  | 'PENDENTE DE REGULARIZAÇÃO'
  | 'SUSPENSA'
  | 'CANCELADA'
  | 'NULA'
  | 'TITULAR FALECIDO'
  | (string & {});

/** Result of the Consulta em Tempo Real (POST /cpf/realtime). */
export interface RealtimeResult {
  cpf: string;
  name: string;
  /** DD/MM/AAAA */
  birthDate: string;
  /** Always present. Integer or null. **null is not proof of life.** */
  deathYear: number | null;
  /** Situação cadastral at Receita Federal, upper case. */
  situation: Situation;
  emissionDate?: string;
  emissionTime?: string;
  controlCode?: string;
  /** Receita Federal verification link. */
  validationUrl?: string;
  /** Proof page stored by CPFHub.io. Public link to personal data: keep it server-side. */
  validationHtmlUrl?: string;
}

/** Result of GET /quota. */
export interface Quota {
  plan: string;
  /** Rounded down. */
  remainingCredits: number;
  /** May have decimals (real-time lookups cost 1.5). */
  usedCredits: number;
  billingStatus: 'active' | 'free' | (string & {});
  userId: string;
  email: string;
}

export interface BulkSubmitOptions extends RequestOptions {
  /** Optional reference name shown in the dashboard history. */
  fileName?: string;
  /** Optional, informational source format (e.g. CSV). */
  format?: string;
}

/** Response of POST /cpf/bulk (HTTP 202). */
export interface BulkJob {
  jobId: string;
  status: 'processing';
  /** Valid, unique CPFs accepted. */
  totalRecords: number;
  /** CPFs discarded for bad format or check digit. */
  invalid: number;
}

export interface BulkResultItem {
  cpf: string;
  found: boolean;
  name: string | null;
  nameUpper: string | null;
  gender: 'M' | 'F' | null;
  birthDate: string | null;
  day: number | null;
  month: number | null;
  year: number | null;
}

/** Response of GET /cpf/bulk/{jobId}. Field names are kept exactly as the API sends them. */
export interface BulkStatus {
  id: string;
  status: 'processing' | 'done' | 'failed';
  file_name: string | null;
  format: string | null;
  total_records: number;
  processed: number;
  found: number;
  not_found: number;
  skipped: number;
  error: string | null;
  created_at: string;
  updated_at: string;
  cpfs: BulkResultItem[];
}

export interface BulkWaitOptions extends RequestOptions {
  /** Poll interval in ms (default 2000). */
  intervalMs?: number;
  /** Give up after this many ms (default 600000 = 10 min). Throws CPFHubTimeoutError. */
  maxWaitMs?: number;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** Base error. `status` is the HTTP status (0 for network errors and timeouts). */
export class CPFHubError extends Error {
  readonly status: number;
  /** Seconds to wait, from the Retry-After header (429). */
  readonly retryAfter?: number;
  /** Parsed response body, when there is one. */
  readonly body?: unknown;

  constructor(message: string, status = 0, options: { retryAfter?: number; body?: unknown; cause?: unknown } = {}) {
    super(message);
    this.name = new.target.name;
    this.status = status;
    if (options.retryAfter !== undefined) this.retryAfter = options.retryAfter;
    if (options.body !== undefined) this.body = options.body;
    if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}
/** 400: invalid input (for example a CPF without 11 digits, or more than 10,000 CPFs in a batch). */
export class BadRequestError extends CPFHubError {}
/** 401: missing, invalid or inactive API key. */
export class AuthenticationError extends CPFHubError {}
/** 403: out of credits on a plan without overage, or account inactive/blocked. */
export class ForbiddenError extends CPFHubError {}
/** 404: CPF (or bulk job) not found. Not billed. */
export class NotFoundError extends CPFHubError {}
/** 422: wrong check digit, or Receita Federal refused the real-time lookup (e.g. birth date mismatch). Not billed. */
export class UnprocessableEntityError extends CPFHubError {}
/** 429: per-minute rate limit. Wait `retryAfter` seconds. Not billed. */
export class RateLimitError extends CPFHubError {}
/** 5xx: temporary failure (502/503 on real time: Receita Federal slow or busy). Not billed. */
export class ServerError extends CPFHubError {}
/** The request did not finish in time. On real time, the call may have completed and been billed: do not retry blindly. */
export class CPFHubTimeoutError extends CPFHubError {}
/** Network failure before a response was received. */
export class CPFHubConnectionError extends CPFHubError {}

function errorFor(status: number, message: string, body: unknown, retryAfter?: number): CPFHubError {
  const opts = { body, retryAfter };
  switch (status) {
    case 400: return new BadRequestError(message, status, opts);
    case 401: return new AuthenticationError(message, status, opts);
    case 403: return new ForbiddenError(message, status, opts);
    case 404: return new NotFoundError(message, status, opts);
    case 422: return new UnprocessableEntityError(message, status, opts);
    case 429: return new RateLimitError(message, status, opts);
    default:
      return status >= 500 ? new ServerError(message, status, opts) : new CPFHubError(message, status, opts);
  }
}

/** Reads the message from both API error formats. */
export function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const b = body as { error?: unknown; message?: unknown };
    if (b.error && typeof b.error === 'object' && typeof (b.error as { message?: unknown }).message === 'string') {
      return (b.error as { message: string }).message;
    }
    if (typeof b.message === 'string') return b.message;
    if (typeof b.error === 'string') return b.error;
  }
  return `CPFHub API returned HTTP ${status}`;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value.trim());
  if (Number.isFinite(n) && n >= 0) return Math.ceil(n);
  const date = Date.parse(value);
  if (!Number.isNaN(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  return undefined;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Strips the mask. Throws TypeError unless the result has 11 digits. */
export function normalizeCpf(cpf: string): string {
  if (typeof cpf !== 'string' && typeof cpf !== 'number') throw new TypeError('cpf must be a string');
  const digits = String(cpf).replace(/\D/g, '');
  if (digits.length !== 11) throw new TypeError('Invalid CPF: it must have 11 digits');
  return digits;
}

/** Local check-digit validation (no API call, no credit). */
export function isValidCpf(cpf: string): boolean {
  const d = String(cpf ?? '').replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

/** Accepts DD/MM/AAAA, DDMMAAAA or AAAA-MM-DD and returns DD/MM/AAAA. */
export function normalizeBirthDate(birthDate: string): string {
  if (typeof birthDate !== 'string') throw new TypeError('birthDate must be a string (DD/MM/AAAA)');
  const s = birthDate.trim();
  let m = /^(\d{2})\/?(\d{2})\/?(\d{4})$/.exec(s);
  if (m) return `${m[1]}/${m[2]}/${m[3]}`;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  throw new TypeError('Invalid birthDate: use DD/MM/AAAA');
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(t); reject(signal!.reason); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

interface InternalRequest {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  timeoutMs: number;
  signal?: AbortSignal;
  realtime?: boolean;
}

export class CPFHub {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly realtimeTimeoutMs: number;
  readonly bulk: {
    /** POST /cpf/bulk: queue up to 10,000 CPFs (simple lookup; 1 credit per CPF found). Not idempotent. */
    submit: (cpfs: string[], options?: BulkSubmitOptions) => Promise<BulkJob>;
    /** GET /cpf/bulk/{jobId}: progress and results. Free. */
    status: (jobId: string, options?: RequestOptions) => Promise<BulkStatus>;
    /** Polls status until `done` or `failed`. */
    wait: (jobId: string, options?: BulkWaitOptions) => Promise<BulkStatus>;
  };
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor(options: CPFHubOptions) {
    if (!options || !options.apiKey) {
      throw new TypeError('apiKey is required. Get a free key at https://app.cpfhub.io');
    }
    const f = options.fetch ?? (globalThis.fetch as typeof fetch | undefined);
    if (!f) throw new TypeError('No fetch implementation found. Use Node 18+ or pass options.fetch');
    this.#apiKey = options.apiKey;
    this.#fetch = f;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.realtimeTimeoutMs = options.realtimeTimeoutMs ?? DEFAULT_REALTIME_TIMEOUT_MS;
    this.bulk = {
      submit: (cpfs, opts) => this.#bulkSubmit(cpfs, opts),
      status: (jobId, opts) => this.#bulkStatus(jobId, opts),
      wait: (jobId, opts) => this.#bulkWait(jobId, opts),
    };
  }

  /**
   * Consulta Simples: GET /cpf/{cpf}. Name, gender and birth date.
   * 1 credit when found; 404 (NotFoundError) is free.
   */
  async lookup(cpf: string, options: RequestOptions = {}): Promise<Person> {
    const digits = normalizeCpf(cpf);
    return this.#request<Person>({
      method: 'GET',
      path: `/cpf/${digits}`,
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
      signal: options.signal,
    });
  }

  /**
   * Consulta em Tempo Real at Receita Federal: POST /cpf/realtime.
   * Default timeout 60 s. 1.5 credits, only on HTTP 200.
   * Never retried automatically: the POST is not idempotent.
   */
  async lookupRealtime(cpf: string, birthDate: string, options: RequestOptions = {}): Promise<RealtimeResult> {
    const body = { cpf: normalizeCpf(cpf), birthDate: normalizeBirthDate(birthDate) };
    const data = await this.#request<RealtimeResult>({
      method: 'POST',
      path: '/cpf/realtime',
      body,
      timeoutMs: options.timeoutMs ?? this.realtimeTimeoutMs,
      signal: options.signal,
      realtime: true,
    });
    if (data && data.deathYear === undefined) data.deathYear = null;
    return data;
  }

  /** GET /quota: plan and credits. Free. */
  async quota(options: RequestOptions = {}): Promise<Quota> {
    return this.#request<Quota>({
      method: 'GET',
      path: '/quota',
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
      signal: options.signal,
    });
  }

  async #bulkSubmit(cpfs: string[], options: BulkSubmitOptions = {}): Promise<BulkJob> {
    if (!Array.isArray(cpfs) || cpfs.length === 0) throw new TypeError('cpfs must be a non-empty array');
    if (cpfs.length > MAX_BULK_CPFS) throw new RangeError(`At most ${MAX_BULK_CPFS} CPFs per bulk request`);
    const body: Record<string, unknown> = { cpfs: cpfs.map((c) => String(c)) };
    if (options.fileName) body.fileName = options.fileName;
    if (options.format) body.format = options.format;
    return this.#request<BulkJob>({
      method: 'POST',
      path: '/cpf/bulk',
      body,
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
      signal: options.signal,
    });
  }

  async #bulkStatus(jobId: string, options: RequestOptions = {}): Promise<BulkStatus> {
    if (!jobId) throw new TypeError('jobId is required');
    return this.#request<BulkStatus>({
      method: 'GET',
      path: `/cpf/bulk/${encodeURIComponent(jobId)}`,
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
      signal: options.signal,
    });
  }

  async #bulkWait(jobId: string, options: BulkWaitOptions = {}): Promise<BulkStatus> {
    const interval = options.intervalMs ?? 2_000;
    const deadline = Date.now() + (options.maxWaitMs ?? 600_000);
    for (;;) {
      const s = await this.#bulkStatus(jobId, options);
      if (s.status === 'done' || s.status === 'failed') return s;
      if (Date.now() + interval > deadline) {
        throw new CPFHubTimeoutError(`Bulk job ${jobId} still processing after maxWaitMs`);
      }
      await sleep(interval, options.signal);
    }
  }

  async #request<T>(req: InternalRequest): Promise<T> {
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), req.timeoutMs);
    const onAbort = () => timeoutController.abort();
    req.signal?.addEventListener('abort', onAbort, { once: true });
    if (req.signal?.aborted) timeoutController.abort();

    const headers: Record<string, string> = {
      'x-api-key': this.#apiKey,
      accept: 'application/json',
      'user-agent': `cpfhub-node/${VERSION}`,
    };
    if (req.body !== undefined) headers['content-type'] = 'application/json';

    let res: Response;
    let text: string;
    try {
      res = await this.#fetch(`${this.baseUrl}${req.path}`, {
        method: req.method,
        headers,
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
        signal: timeoutController.signal,
        // fetch keeps custom headers on a cross-origin redirect: following one would leak x-api-key.
        redirect: 'manual',
      });
      text = await res.text();
    } catch (err) {
      if (timeoutController.signal.aborted && !req.signal?.aborted) {
        throw new CPFHubTimeoutError(
          req.realtime
            ? `Real-time lookup timed out after ${req.timeoutMs} ms. It may have completed and been billed: do not retry blindly (check quota() first).`
            : `Request timed out after ${req.timeoutMs} ms`,
          0,
          { cause: err },
        );
      }
      if (req.signal?.aborted) throw err;
      // The original message may contain the URL, which has the CPF.
      throw new CPFHubConnectionError('Could not reach the CPFHub.io API', 0);
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', onAbort);
    }

    let json: unknown = undefined;
    if (text) {
      try { json = JSON.parse(text); } catch { json = text; }
    }

    if (!res.ok) {
      throw errorFor(res.status, errorMessage(json, res.status), json, parseRetryAfter(res.headers.get('retry-after')));
    }
    if (json && typeof json === 'object' && 'data' in json) {
      return (json as { data: T }).data;
    }
    return json as T;
  }
}

export default CPFHub;
