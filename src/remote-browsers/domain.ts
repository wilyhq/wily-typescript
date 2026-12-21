import { z } from 'zod';

export const browserStatusSchema = z.enum([
  'pending',
  'running',
  'releasing',
  'completed',
  'timed_out',
  'failed',
]);
export type BrowserStatus = z.infer<typeof browserStatusSchema>;
export const endReasonSchema = z.enum([
  'released',
  'timeout',
  'idle',
  'crashed',
  'admin_stopped',
  'limit',
]);
export type EndReason = z.infer<typeof endReasonSchema>;
const LIVE: ReadonlySet<string> = new Set(['pending', 'running', 'releasing']);
const ENDED: ReadonlySet<string> = new Set(['completed', 'timed_out', 'failed']);

// What the server accepts (its create rules): 60 s at least, sides of 1…7680 px, 4 KB of metadata.
const METADATA_MAX_BYTES = 4096;
const side = z.int().min(1).max(7680);
export const browserRequestSchema = z
  .strictObject({
    /** How long it lives, from 60 s; the workspace caps it (1800 by default). Default 300. */
    timeout_s: z.int().min(60).optional(),
    /** Default 1920×1080. */
    viewport: z.strictObject({ width: side, height: side }).optional(),
    /** Your own labels, up to 4 KB of JSON. */
    metadata: z
      .record(z.string(), z.unknown())
      .refine(
        (m) => Buffer.byteLength(JSON.stringify(m)) <= METADATA_MAX_BYTES,
        `metadata is at most ${METADATA_MAX_BYTES} bytes of JSON`,
      )
      .optional(),
    /** A cloud profile of the workspace to wear: its fingerprint and newest cookies. */
    profile_id: z.string().min(1).optional(),
    /** With `profile_id`: at a regular end the cookies become the profile's newest state. */
    persist_profile: z.boolean().optional(),
    /**
     * Your own proxy, not saved anywhere: `socks5://user:pass@host:port`, `http://…` or `https://…`.
     * The login reaches the server's forwarder only, never the browser; WebRTC's UDP goes through a
     * SOCKS5 proxy and is blocked over HTTP. With `profile_id`, its geo follows this proxy's exit.
     */
    proxy_url: z.string().min(1).optional(),
    /** A proxy saved in the workspace, instead of `proxy_url`. */
    proxy_id: z.string().min(1).optional(),
    /**
     * Without `profile_id`: the one-time persona's OS — a fresh fingerprint every time, its time zone,
     * language and position from the address sites see, nothing saved. Default `windows11`; `none` —
     * the bare core (a Linux server).
     */
    os: z.enum(['windows11', 'windows10', 'macos', 'linux', 'none']).optional(),
  })
  .refine((r) => !(r.os && r.profile_id), {
    message: "os is for a browser without profile_id: the profile's own OS is worn",
    path: ['os'],
  })
  .refine((r) => !(r.proxy_url && r.proxy_id), {
    message: 'one proxy: proxy_id or proxy_url, not both',
    path: ['proxy_url'],
  })
  .refine((r) => !r.persist_profile || r.profile_id, {
    message: 'persist_profile needs profile_id: a clean browser has no profile to save into',
    path: ['persist_profile'],
  });
export type BrowserRequest = z.input<typeof browserRequestSchema>;
export const browserListStatusSchema = z.union([browserStatusSchema, z.literal('live')]);
export type BrowserListStatus = z.infer<typeof browserListStatusSchema>;

/**
 * Where to reach a running browser. Both URLs carry the same token: it opens this browser only,
 * until `reconnect` replaces it or the browser ends. Non-enumerable, so logging or JSON-encoding
 * the object does not print them.
 */
export class Connection {
  /** CDP WebSocket for `chromium.connectOverCDP` or `puppeteer.connect`; one client at a time. */
  declare readonly connect_url: string;
  /** A page with the browser's screen that takes clicks and keys; embeds in an iframe. */
  declare readonly live_url: string | null;
  constructor(d: { connect_url: string; live_url?: string | null | undefined }) {
    Object.defineProperty(this, 'connect_url', { value: d.connect_url, enumerable: false });
    Object.defineProperty(this, 'live_url', { value: d.live_url ?? null, enumerable: false });
    Object.freeze(this);
  }
}
export const connectionSchema = z
  .object({ connect_url: z.string(), live_url: z.string().nullish() })
  .transform((d) => new Connection(d));

const viewportSchema = z.object({ width: z.int(), height: z.int() });
const browserDataSchema = z.object({
  id: z.string(),
  workspace_id: z.string(),
  // A status or reason from a newer server stays a string instead of failing the script.
  status: z.union([browserStatusSchema, z.string()]),
  end_reason: z.union([endReasonSchema, z.string()]).nullish(),
  created_at: z.string(),
  started_at: z.string().nullish(),
  ended_at: z.string().nullish(),
  expires_at: z.string().nullish(),
  timeout_s: z.int(),
  viewport: viewportSchema,
  metadata: z.record(z.string(), z.unknown()).default({}),
  created_by: z.object({ kind: z.string(), id: z.string() }).nullish(),
  browser_ms: z.int().default(0),
  profile_id: z.string().nullish(),
  persist_profile: z.boolean().default(false),
  proxy_id: z.string().nullish(),
  proxy: z.string().nullish(),
  persona: z.string().default('none'),
  os: z.string().nullish(),
  connect_url: z.string().optional(),
  live_url: z.string().nullish(),
});
type BrowserData = z.infer<typeof browserDataSchema>;

/**
 * A browser on the wily server (`BrowserOut`). `connect_url` and `live_url` are set by `create`
 * only — `get` and `list` do not repeat the token — and are non-enumerable.
 */
export class RemoteBrowser {
  readonly id: string;
  readonly workspace_id: string;
  readonly status: BrowserStatus | (string & {});
  readonly end_reason: EndReason | (string & {}) | null;
  readonly created_at: string;
  readonly started_at: string | null;
  readonly ended_at: string | null;
  readonly expires_at: string | null;
  readonly timeout_s: number;
  readonly viewport: { width: number; height: number };
  readonly metadata: Record<string, unknown>;
  readonly created_by: { kind: string; id: string } | null;
  readonly browser_ms: number;
  readonly profile_id: string | null;
  readonly persist_profile: boolean;
  /** The saved proxy it goes out through. */
  readonly proxy_id: string | null;
  /** The proxy it goes out through, as `scheme://host:port` — the server never returns the login. */
  readonly proxy: string | null;
  /** What it wears: `profile`, a `one_time` persona (fresh fingerprint, nothing saved), or `none`. */
  readonly persona: string;
  /** The OS its fingerprint claims; null — the bare core (Linux). */
  readonly os: string | null;
  declare readonly connection: Connection | null;
  readonly #data: BrowserData;
  constructor(d: BrowserData, connection: Connection | null = null) {
    this.#data = d;
    this.id = d.id;
    this.workspace_id = d.workspace_id;
    this.status = d.status;
    this.end_reason = d.end_reason ?? null;
    this.created_at = d.created_at;
    this.started_at = d.started_at ?? null;
    this.ended_at = d.ended_at ?? null;
    this.expires_at = d.expires_at ?? null;
    this.timeout_s = d.timeout_s;
    this.viewport = d.viewport;
    this.metadata = d.metadata;
    this.created_by = d.created_by ?? null;
    this.browser_ms = d.browser_ms;
    this.profile_id = d.profile_id ?? null;
    this.persist_profile = d.persist_profile;
    this.proxy_id = d.proxy_id ?? null;
    this.proxy = d.proxy ?? null;
    this.persona = d.persona;
    this.os = d.os ?? null;
    const found = d.connect_url
      ? new Connection({ connect_url: d.connect_url, live_url: d.live_url })
      : connection;
    Object.defineProperty(this, 'connection', { value: found, enumerable: false });
    Object.freeze(this);
  }
  /** Still taking up a place: pending, running or closing. */
  get live(): boolean {
    return LIVE.has(this.status);
  }
  get running(): boolean {
    return this.status === 'running';
  }
  get ended(): boolean {
    return ENDED.has(this.status);
  }
  /** The CDP WebSocket. Throws on a browser read with `get`/`list`: use `reconnect(id)`. */
  get connect_url(): string {
    if (!this.connection) throw new TypeError('no connect_url: get one with reconnect(browserId)');
    return this.connection.connect_url;
  }
  get live_url(): string | null {
    return this.connection?.live_url ?? null;
  }
  /** The same browser with the URLs of an earlier answer (the server repeats them only once). */
  withConnection(connection: Connection | null): RemoteBrowser {
    return new RemoteBrowser(this.#data, connection);
  }
}
export const remoteBrowserSchema = browserDataSchema.transform((d) => new RemoteBrowser(d));

export const browserPageSchema = z.object({ id: z.string(), url: z.string(), title: z.string() });
export type BrowserPage = z.infer<typeof browserPageSchema>;
export const navigationSchema = z.object({
  browser_id: z.string(),
  at: z.string(),
  url: z.string(),
  host: z.string(),
  blocked: z.boolean(),
});
export type Navigation = z.infer<typeof navigationSchema>;
const usedSchema = z.object({ used: z.int(), limit: z.int() });
export const browsersUsageSchema = z.object({ concurrent: usedSchema, minutes: usedSchema });
export type BrowsersUsage = z.infer<typeof browsersUsageSchema>;
export function pageOf<T extends z.ZodType>(item: T) {
  return z.object({
    data: z.array(item),
    meta: z.object({ pagination: z.object({ count: z.int() }) }),
  });
}
