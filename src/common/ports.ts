export interface CallOptions {
  body?: unknown;
  query?: object;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** JSON is unknown until a context's response schema validates it. */
export interface LocalApi {
  call(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options?: CallOptions,
  ): Promise<Record<string, unknown>>;
}

export interface WaitOptions {
  timeoutMs?: number;
  intervalMs?: number;
  signal?: AbortSignal;
}

export interface Clock {
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

/** The wily server's JSON API: an object, a list, or `null` for an empty answer. */
export interface ServerApi {
  call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    options?: Pick<CallOptions, 'body' | 'query' | 'signal'>,
  ): Promise<unknown>;
}
