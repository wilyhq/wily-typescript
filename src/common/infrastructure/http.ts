import { startupHint } from './startup.ts';
import { Pool } from 'undici';
import { z } from 'zod';
import type { Door } from '../domain.ts';
import { jsonObjectSchema } from '../domain.ts';
import { errorFor, UnavailableError, WilyError } from '../errors.ts';
import type { CallOptions, Clock, LocalApi } from '../ports.ts';
import { setTimeout } from 'node:timers/promises';

const errorSchema = z.object({
  error: z.object({ code: z.string().default('failure'), message: z.string().optional() }),
});
export const systemClock: Clock = {
  now: () => performance.now(),
  sleep: async (ms, signal) => {
    await setTimeout(ms, undefined, { signal });
  },
};

/** Owns its pool. Never modifies global fetch/dispatchers or uses environment proxies. */
export class HttpApi implements LocalApi {
  private readonly pool: Pool;
  constructor(
    private readonly door: Door,
    private readonly timeoutMs = 30_000,
  ) {
    this.pool = new Pool(door.kind === 'tcp' ? `http://${door.address}` : 'http://localhost', {
      connections: 4,
      pipelining: 1,
      maxResponseSize: 32 * 1024 * 1024,
      connect: { timeout: 5000, ...(door.kind === 'tcp' ? {} : { socketPath: door.address }) },
    });
  }

  async call(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options: CallOptions = {},
  ): Promise<Record<string, unknown>> {
    const query = queryString(options.query);
    const timeoutMs = Math.max(1, Math.ceil(options.timeoutMs ?? this.timeoutMs));
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
    let status: number;
    let text: string;
    try {
      const response = await this.pool.request({
        method,
        path: `${path}${query.size ? `?${query}` : ''}`,
        headers: requestHeaders(this.door, options),
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        headersTimeout: timeoutMs,
        bodyTimeout: timeoutMs,
        signal,
      });
      status = response.statusCode;
      text = await response.body.text();
    } catch (cause) {
      if (options.signal?.aborted) throw options.signal.reason;
      // Do not include raw transport errors: they can contain sensitive headers.
      throw connectionError(method, path, cause);
    }
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = null;
    }
    if (status >= 400) throw responseError(status, parsed, path);
    if (status >= 300)
      throw new WilyError('unexpected redirect from the local API (not followed)', status);
    const result = jsonObjectSchema.safeParse(parsed);
    if (!result.success) throw new WilyError('expected a JSON object from the app', status);
    return result.data;
  }
  async close(): Promise<void> {
    await this.pool.close();
  }
}

function queryString(params: object = {}): URLSearchParams {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) query.set(k, String(v));
  }
  return query;
}
function requestHeaders(door: Door, options: CallOptions): Record<string, string> {
  return {
    'user-agent': 'wily-client-typescript',
    ...(door.kind === 'tcp' ? { authorization: `Bearer ${door.token}` } : {}),
    ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
    ...options.headers,
  };
}

function responseError(status: number, parsed: unknown, path: string): WilyError {
  const error = errorSchema.safeParse(parsed);
  if (error.success)
    return errorFor(
      error.data.error.code,
      error.data.error.message ?? 'the app refused the request',
      status,
    );
  if (status === 401)
    return errorFor('auth_required', 'the app refused the token: re-read desktop.json', status);
  if (status === 403) return errorFor('denied', 'the app refused this request', status);
  if (status === 404) return errorFor('not_found', `the app has no ${path}`, status);
  return new WilyError(`the app returned HTTP ${status}`, status);
}

function connectionError(method: string, path: string, cause: unknown): UnavailableError {
  const stopped =
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    (cause.code === 'ECONNREFUSED' || cause.code === 'ENOENT');
  const hint = stopped ? `. ${startupHint()}` : '';
  return new UnavailableError(`cannot reach the Wily app for ${method} ${path}${hint}`, undefined, {
    cause,
  });
}
