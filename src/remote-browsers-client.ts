import { systemClock } from './common/infrastructure/http.ts';
import { ServerHttpApi } from './common/infrastructure/server.ts';
import { RemoteBrowserOperations } from './remote-browsers/application.ts';

export interface RemoteBrowsersOptions {
  /** A workspace key with the `browsers` scope; default `WILY_API_KEY`. */
  apiKey?: string;
  /** Another wily server; default `WILY_API_URL` or https://api.wily.bot. */
  baseUrl?: string;
  timeoutMs?: number;
}

/**
 * Remote browsers of a workspace: no desktop app, no local browser — a workspace key and the
 * wily server. `await using` closes the HTTP pool; the browsers end with `close(id)`.
 *
 * ```ts
 * await using remote = new RemoteBrowsers();
 * await remote.session({}, async (browser) => {
 *   const cdp = await chromium.connectOverCDP(browser.connect_url);
 * });
 * ```
 */
export class RemoteBrowsers extends RemoteBrowserOperations implements AsyncDisposable {
  readonly #api: ServerHttpApi;
  constructor(options: RemoteBrowsersOptions = {}) {
    const api = new ServerHttpApi(options.apiKey, options.baseUrl, options.timeoutMs);
    super(api, systemClock);
    this.#api = api;
  }
  get baseUrl(): string {
    return this.#api.baseUrl;
  }
  /** Closes the HTTP connections; the browsers live on. */
  async closeClient(): Promise<void> {
    await this.#api.close();
  }
  async [Symbol.asyncDispose](): Promise<void> {
    await this.closeClient();
  }
}
