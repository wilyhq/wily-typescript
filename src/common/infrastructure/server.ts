import { Pool } from 'undici';
import { z } from 'zod';
import { errorFor, UsageError, WilyError } from '../errors.ts';
import type { CallOptions, ServerApi } from '../ports.ts';

const SERVER_URL = 'https://api.wily.bot';
const API_KEY_ENV = 'WILY_API_KEY';
const SERVER_URL_ENV = 'WILY_API_URL';

const errorsSchema = z.object({
  errors: z
    .array(
      z.object({
        message: z.string().optional(),
        error_code: z.string().optional(),
        field_name: z.string().nullish(),
      }),
    )
    .min(1),
  details: z.record(z.string(), z.unknown()).optional(),
});
// The class a status means; the server's own code goes in `reason`.
const byStatus: Record<number, string> = {
  400: 'usage',
  401: 'auth_required',
  403: 'denied',
  404: 'not_found',
  409: 'conflict',
  422: 'usage',
  429: 'limit',
  502: 'unavailable',
  503: 'unavailable',
  504: 'unavailable',
};

function resolveKey(apiKey: string | undefined): string {
  const key = apiKey ?? process.env[API_KEY_ENV];
  if (!key)
    throw new UsageError(
      `no workspace key: pass apiKey or set ${API_KEY_ENV}. Create one at https://app.wily.bot/settings#keys with the scope this product needs`,
    );
  return key;
}

/**
 * HTTPS to the wily server with a workspace key. Owns its pool; the key lives in a private field
 * and is sent only as `Authorization: Bearer`, never in a URL or an error.
 */
export class ServerHttpApi implements ServerApi {
  readonly baseUrl: string;
  readonly #key: string;
  readonly #pool: Pool;
  readonly #timeoutMs: number;
  constructor(apiKey: string | undefined, baseUrl: string | undefined, timeoutMs = 30_000) {
    this.#key = resolveKey(apiKey);
    this.baseUrl = (baseUrl ?? process.env[SERVER_URL_ENV] ?? SERVER_URL).replace(/\/+$/, '');
    this.#timeoutMs = timeoutMs;
    this.#pool = new Pool(new URL(this.baseUrl).origin, {
      connections: 8,
      connect: { timeout: 10_000 },
    });
  }

  async call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    options: Pick<CallOptions, 'body' | 'query' | 'signal'> = {},
  ): Promise<unknown> {
    const query = queryString(options.query);
    const prefix = new URL(this.baseUrl).pathname.replace(/\/$/, '');
    const deadline = AbortSignal.timeout(this.#timeoutMs);
    let status: number;
    let text: string;
    try {
      const response = await this.#pool.request({
        method,
        path: `${prefix}/api/v1${path}${query.size ? `?${query}` : ''}`,
        headers: {
          'user-agent': 'wily-client-typescript',
          authorization: `Bearer ${this.#key}`,
          ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        headersTimeout: this.#timeoutMs,
        bodyTimeout: this.#timeoutMs,
        signal: options.signal ? AbortSignal.any([options.signal, deadline]) : deadline,
      });
      status = response.statusCode;
      text = await response.body.text();
    } catch (cause) {
      if (options.signal?.aborted) throw options.signal.reason;
      // Raw transport errors can carry request headers: name the request only.
      throw errorFor('network', `cannot reach ${this.baseUrl} for ${method} ${path}`, undefined, {
        cause,
      });
    }
    const parsed = parseJson(text);
    if (status >= 400) throw serverError(status, parsed, text);
    if (status >= 300) throw new WilyError('unexpected redirect from the wily server', status);
    return parsed;
  }
  async close(): Promise<void> {
    await this.#pool.close();
  }
}

function queryString(params: object = {}): URLSearchParams {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null) query.set(k, String(v));
  return query;
}
function parseJson(text: string): unknown {
  try {
    return text ? (JSON.parse(text) as unknown) : null;
  } catch {
    return null;
  }
}

function serverError(status: number, parsed: unknown, text: string): WilyError {
  const body = errorsSchema.safeParse(parsed);
  const code = byStatus[status] ?? 'failure';
  if (!body.success)
    return errorFor(code, text.slice(0, 200) || `the wily server returned HTTP ${status}`, status);
  const [first] = body.data.errors;
  const details = body.data.details;
  let message = first?.message ?? `HTTP ${status}`;
  if (first?.field_name) message = `${first.field_name}: ${message}`;
  if (typeof details?.['hint'] === 'string') message = `${message} (${details['hint']})`;
  return errorFor(code, message, status, { reason: first?.error_code, details });
}
