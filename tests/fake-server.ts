import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { RemoteBrowsers } from '../src/index.ts';

export const KEY = `wily_sk_test_${'x'.repeat(32)}`;
const NOW = '2026-12-19T10:00:00Z';
const LIVE = new Set(['pending', 'running', 'releasing']);
type Row = Record<string, unknown> & { id: string; status: string; timeout_s: number };
type Answer = [number, unknown];
const bodySchema = z.record(z.string(), z.unknown());

function errors(status: number, code: string, message: string, details?: object): Answer {
  return [
    status,
    {
      errors: [{ message, error_code: code, status_code: status, field_name: null }],
      ...(details ? { details } : {}),
    },
  ];
}

/**
 * The remote-browser routes of the wily server, in memory, over real HTTP, with its wire shapes.
 * A new browser is `pending` until read once; a closed one is `releasing` until read once more.
 */
export class FakeServer implements AsyncDisposable {
  readonly server = createServer((req, res) => void this.handle(req, res));
  readonly browsers = new Map<string, Row>();
  readonly tokens = new Map<string, string>();
  readonly seen: { method: string; path: string; body: unknown }[] = [];
  readonly profiles = new Set<string>();
  concurrentLimit = 2;
  startFails = false;

  static async start(): Promise<FakeServer> {
    const fake = new FakeServer();
    fake.server.listen(0, '127.0.0.1');
    await once(fake.server, 'listening');
    return fake;
  }
  get url(): string {
    const address = this.server.address();
    if (!address || typeof address === 'string') throw new Error('not listening');
    return `http://127.0.0.1:${address.port}`;
  }
  client(apiKey = KEY): RemoteBrowsers {
    return new RemoteBrowsers({ apiKey, baseUrl: this.url });
  }
  async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, 'close');
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let text = '';
    for await (const chunk of req) text += String(chunk);
    const url = new URL(req.url ?? '/', 'http://x');
    const body = text ? bodySchema.parse(JSON.parse(text)) : {};
    let answer: Answer;
    if (req.headers.authorization !== `Bearer ${KEY}`)
      answer = errors(401, 'not_authenticated', 'Not authenticated');
    else {
      this.seen.push({ method: req.method ?? '', path: url.pathname, body: text ? body : null });
      answer = this.route(req.method ?? '', url, body);
    }
    const [status, payload] = answer;
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(payload === null ? undefined : JSON.stringify(payload));
  }

  private route(method: string, url: URL, body: Record<string, unknown>): Answer {
    const m = /^\/api\/v1\/browsers\/([^/]+)(\/[a-z]+)?$/.exec(url.pathname);
    const id = m?.[1] ?? '';
    const key = `${method} ${m ? `/browsers/:id${m[2] ?? ''}` : url.pathname.replace('/api/v1', '')}`;
    const browser = this.browsers.get(id);
    if (m && !browser) return errors(404, 'browser_not_found', 'Browser not found');
    switch (key) {
      case 'POST /browsers':
        return this.create(body);
      case 'GET /browsers':
        return this.list(url.searchParams);
      case 'GET /usage':
        return [200, { render: { used: 0, limit: 1 }, browsers: this.usage() }];
      case 'GET /browsers/:id':
        return [200, this.advance(browser!)];
      case 'DELETE /browsers/:id':
        if (browser!.status === 'pending' || browser!.status === 'running')
          browser!.status = 'releasing';
        return [204, null];
      default:
        return this.running(key, browser!, body, url.searchParams);
    }
  }
  private running(key: string, b: Row, body: Record<string, unknown>, q: URLSearchParams): Answer {
    if (key === 'GET /browsers/:id/navigations') {
      const all = ['example.com', 'example.org', 'bank.example'].map((host, i) => ({
        browser_id: b.id,
        workspace_id: 'w',
        at: NOW,
        url: `https://${host}/`,
        host,
        blocked: i === 2,
      }));
      return [200, paginate(all, q)];
    }
    if (b.status !== 'running') return errors(409, 'browser_not_running', 'Not running');
    if (key === 'GET /browsers/:id/pages')
      return [200, [{ id: 'A1', url: 'https://example.com/', title: 'Example Domain' }]];
    if (key === 'POST /browsers/:id/connect') return [200, this.urls(b.id)];
    const more = z.int().parse(body['timeout_s']);
    if (b.timeout_s + more > 1800)
      return errors(409, 'browser_timeout_limit', 'Past the ceiling', {
        left_s: 1800 - b.timeout_s,
      });
    b.timeout_s += more;
    return [200, b];
  }
  private create(body: Record<string, unknown>): Answer {
    const profile = body['profile_id'];
    if (typeof profile === 'string' && !this.profiles.has(profile))
      return errors(404, 'profile_not_found', 'Profile not found');
    const live = [...this.browsers.values()].filter((b) => LIVE.has(b.status)).length;
    if (live >= this.concurrentLimit)
      return errors(429, 'browser_limit', 'Too many browsers at once', {
        kind: 'browsers_concurrent',
        used: live,
        limit: this.concurrentLimit,
        hint: 'close one',
      });
    const id = randomUUID();
    const row: Row = {
      id,
      workspace_id: 'w',
      status: 'pending',
      end_reason: null,
      created_at: NOW,
      started_at: null,
      ended_at: null,
      expires_at: null,
      timeout_s: typeof body['timeout_s'] === 'number' ? body['timeout_s'] : 300,
      viewport: body['viewport'] ?? { width: 1920, height: 1080 },
      metadata: body['metadata'] ?? {},
      created_by: { kind: 'key', id: 'k' },
      browser_ms: 0,
      profile_id: profile ?? null,
      persist_profile: body['persist_profile'] === true,
    };
    this.browsers.set(id, row);
    return [201, { ...row, ...this.urls(id) }];
  }
  private advance(b: Row): Row {
    if (b.status === 'releasing')
      Object.assign(b, { status: 'completed', end_reason: 'released', ended_at: NOW });
    else if (b.status === 'pending')
      Object.assign(
        b,
        this.startFails
          ? { status: 'failed', end_reason: 'crashed', ended_at: NOW }
          : { status: 'running', started_at: NOW },
      );
    return b;
  }
  private list(q: URLSearchParams): Answer {
    const status = q.get('status');
    const rows = [...this.browsers.values()]
      .toReversed()
      .filter((b) => !status || (status === 'live' ? LIVE.has(b.status) : b.status === status));
    return [200, paginate(rows, q)];
  }
  private usage(): object {
    const live = [...this.browsers.values()].filter((b) => LIVE.has(b.status)).length;
    return {
      concurrent: { used: live, limit: this.concurrentLimit },
      minutes: { used: 3, limit: 1200 },
    };
  }
  private urls(id: string): { connect_url: string; live_url: string } {
    const token = `wily_ct_${randomUUID().replaceAll('-', '')}`;
    this.tokens.set(id, token);
    return {
      connect_url: `wss://connect.example/v1/browsers/${id}?token=${token}`,
      live_url: `https://connect.example/v1/browsers/${id}/live?token=${token}`,
    };
  }
}
function paginate(items: unknown[], q: URLSearchParams): object {
  const page = Number(q.get('page') ?? 1);
  const limit = Number(q.get('limit') ?? 20);
  return {
    data: items.slice((page - 1) * limit, page * limit),
    meta: { pagination: { count: items.length, page, limit } },
  };
}
