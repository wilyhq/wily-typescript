import { z } from 'zod';
import { UnavailableError } from '../common/errors.ts';
import type { Clock, ServerApi, WaitOptions } from '../common/ports.ts';
import {
  browserListStatusSchema,
  browserPageSchema,
  browserRequestSchema,
  browsersUsageSchema,
  connectionSchema,
  navigationSchema,
  pageOf,
  remoteBrowserSchema,
} from './domain.ts';
import type {
  BrowserListStatus,
  BrowserPage,
  BrowserRequest,
  BrowsersUsage,
  Connection,
  Navigation,
  RemoteBrowser,
} from './domain.ts';

// The server starts a core in about a second and gives up after 30 s; a released one ends in 5 s.
const START_WAIT_MS = 45_000;
const CLOSE_WAIT_MS = 15_000;
const POLL_MS = 500;
const path = (id: string, tail = ''): string => `/browsers/${encodeURIComponent(id)}${tail}`;

export interface CreateOptions extends WaitOptions {
  /** `false`: return as soon as the server accepted it, still `pending`. Default `true`. */
  wait?: boolean;
}
export interface CloseOptions extends WaitOptions {
  /** Wait until it has ended (it is `releasing` for a few seconds) and return it. */
  wait?: boolean;
}

/**
 * Browsers on the wily server. Each is charged by the minute from `running` to its end: close it
 * (`close`, or `session`) rather than leaving it to its `timeout_s`.
 */
export class RemoteBrowserOperations {
  constructor(
    private readonly api: ServerApi,
    private readonly clock: Clock,
  ) {}

  /** A new browser, `running` and with its `connect_url`; one that fails to start is closed and throws. */
  async create(request: BrowserRequest = {}, options: CreateOptions = {}): Promise<RemoteBrowser> {
    const body = browserRequestSchema.parse(request);
    const created = remoteBrowserSchema.parse(await this.api.call('POST', '/browsers', { body }));
    if (options.wait === false) return created;
    try {
      return (await this.waitRunning(created.id, options)).withConnection(created.connection);
    } catch (error) {
      await this.api.call('DELETE', path(created.id)).catch(() => undefined);
      throw error;
    }
  }
  async waitRunning(id: string, options: WaitOptions = {}): Promise<RemoteBrowser> {
    const timeoutMs = options.timeoutMs ?? START_WAIT_MS;
    const deadline = this.clock.now() + timeoutMs;
    for (;;) {
      const browser = await this.get(id);
      if (browser.running) return browser;
      if (browser.ended)
        throw new UnavailableError(`browser ${id} ended before running: ${browser.end_reason}`);
      if (this.clock.now() >= deadline)
        throw new UnavailableError(
          `browser ${id} is still ${browser.status} after ${timeoutMs} ms`,
        );
      await this.clock.sleep(options.intervalMs ?? POLL_MS, options.signal);
    }
  }
  /** Create → work → close, including when the work throws. */
  async session<T>(
    request: BrowserRequest,
    work: (browser: RemoteBrowser) => Promise<T>,
  ): Promise<T> {
    const browser = await this.create(request);
    try {
      return await work(browser);
    } finally {
      await this.close(browser.id);
    }
  }
  async get(id: string): Promise<RemoteBrowser> {
    return remoteBrowserSchema.parse(await this.api.call('GET', path(id)));
  }
  /** The workspace's browsers, newest first, every page. `'live'` — pending, running and closing. */
  async *list(
    status?: BrowserListStatus,
    options: { pageSize?: number } = {},
  ): AsyncGenerator<RemoteBrowser> {
    const query = {
      status: status === undefined ? undefined : browserListStatusSchema.parse(status),
      limit: z
        .int()
        .min(1)
        .max(100)
        .parse(options.pageSize ?? 20),
    };
    yield* this.paginate('/browsers', remoteBrowserSchema, query);
  }
  /** Ends it now (`released`); closing an ended one is fine. `wait` returns it ended. */
  async close(id: string, options: CloseOptions = {}): Promise<RemoteBrowser | undefined> {
    await this.api.call('DELETE', path(id));
    if (!options.wait) return undefined;
    const timeoutMs = options.timeoutMs ?? CLOSE_WAIT_MS;
    const deadline = this.clock.now() + timeoutMs;
    for (;;) {
      const browser = await this.get(id);
      if (browser.ended) return browser;
      if (this.clock.now() >= deadline)
        throw new UnavailableError(
          `browser ${id} is still ${browser.status} after ${timeoutMs} ms`,
        );
      await this.clock.sleep(options.intervalMs ?? POLL_MS, options.signal);
    }
  }
  /** Closes every browser of the workspace not already closing — a cleanup after a crash. */
  async closeAll(): Promise<string[]> {
    const ids: string[] = [];
    for await (const b of this.list('live', { pageSize: 100 }))
      if (b.status !== 'releasing') ids.push(b.id);
    for (const id of ids) await this.api.call('DELETE', path(id));
    return ids;
  }
  /** More seconds from now; past the ceiling — `ConflictError` with `details.left_s`. */
  async extend(id: string, timeoutS: number): Promise<RemoteBrowser> {
    const body = { timeout_s: z.int().positive().parse(timeoutS) };
    return remoteBrowserSchema.parse(await this.api.call('POST', path(id, '/extend'), { body }));
  }
  /** A new token: new URLs; the old ones stop working and their client is cut off. */
  async reconnect(id: string): Promise<Connection> {
    return connectionSchema.parse(await this.api.call('POST', path(id, '/connect')));
  }
  /** Open tabs as the server last saw them; not running — `ConflictError`. */
  async pages(id: string): Promise<BrowserPage[]> {
    return z.array(browserPageSchema).parse(await this.api.call('GET', path(id, '/pages')));
  }
  /** Main-frame navigations, newest first, kept 14 days, without query strings. */
  async *navigations(id: string, options: { pageSize?: number } = {}): AsyncGenerator<Navigation> {
    yield* this.paginate(path(id, '/navigations'), navigationSchema, {
      limit: options.pageSize ?? 50,
    });
  }
  async usage(): Promise<BrowsersUsage> {
    const body = z.object({ browsers: browsersUsageSchema });
    return body.parse(await this.api.call('GET', '/usage')).browsers;
  }

  private async *paginate<T extends z.ZodType>(
    route: string,
    item: T,
    query: Record<string, unknown>,
  ): AsyncGenerator<z.output<T>> {
    const schema = pageOf(item);
    for (let page = 1, seen = 0; ; page++) {
      const answer = schema.parse(await this.api.call('GET', route, { query: { ...query, page } }));
      yield* answer.data as z.output<T>[];
      seen += answer.data.length;
      if (!answer.data.length || seen >= answer.meta.pagination.count) return;
    }
  }
}
