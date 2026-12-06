import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { Wily } from '../src/index.ts';
import { jsonObjectSchema } from '../src/common/domain.ts';

type Row = Record<string, unknown> & { id: string };
export type DoorKind = 'tcp' | 'ipc';
export const doors: DoorKind[] = ['tcp', 'ipc'];
export interface SeenRequest {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown>;
}
export class FakeApp implements AsyncDisposable {
  readonly server = createServer((req, res) => {
    void this.handle(req, res).catch(() => {
      res.writeHead(500).end('{}');
    });
  });
  readonly proxies = new Map<string, Row>();
  readonly profiles = new Map<string, Row>();
  readonly folders = new Map<string, Row>();
  readonly seen: SeenRequest[] = [];
  readonly cdpMethods: string[] = [];
  readonly browsers: ReturnType<typeof createServer>[] = [];
  readonly websockets: WebSocketServer[] = [];
  signedIn = true;
  loginState = 'pending';
  failStop = false;
  omitDevtools = false;
  raw: { status: number; text: string } | undefined;
  delayMs = 0;
  readonly token = 'test-token-never-log';
  root = '';
  socket = '';
  port = 0;

  static async start(kind: DoorKind): Promise<FakeApp> {
    const app = new FakeApp();
    app.root = await mkdtemp(join(tmpdir(), 'wts-'));
    app.socket =
      process.platform === 'win32'
        ? `\\\\.\\pipe\\wily-test-${randomUUID()}`
        : join(app.root, 'app.sock');
    app.server.listen(kind === 'tcp' ? { host: '127.0.0.1', port: 0 } : app.socket);
    await once(app.server, 'listening');
    const address = app.server.address();
    if (address && typeof address !== 'string') app.port = address.port;
    await writeFile(
      join(app.root, 'desktop.json'),
      JSON.stringify(
        kind === 'tcp' ? { port: app.port, token: app.token } : { socket: app.socket },
      ),
    );
    return app;
  }
  async connect(timeoutMs = 1000): Promise<Wily> {
    return Wily.connect({ dataDir: this.root, timeoutMs });
  }
  async [Symbol.asyncDispose](): Promise<void> {
    for (const ws of this.websockets) {
      for (const client of ws.clients) client.terminate();
      ws.close();
    }
    for (const server of [...this.browsers, this.server]) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    }
    await rm(this.root, { recursive: true, force: true });
  }
  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(z.instanceof(Buffer).parse(chunk));
    const text = Buffer.concat(chunks).toString();
    const body = text ? jsonObjectSchema.parse(JSON.parse(text)) : {};
    const method = req.method ?? 'GET';
    this.seen.push({ method, path: url.pathname, headers: req.headers, body });
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.raw) {
      res.writeHead(this.raw.status).end(this.raw.text);
      return;
    }
    if (this.port && req.headers.authorization !== `Bearer ${this.token}`) {
      res.writeHead(401).end();
      return;
    }
    try {
      const answer = await this.route(method, url, body, req.headers);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(answer));
    } catch (e) {
      const error = z
        .object({ status: z.number(), code: z.string(), message: z.string() })
        .safeParse(e);
      if (!error.success) throw e;
      res.writeHead(error.data.status).end(JSON.stringify({ error: error.data }));
    }
  }
  private networkAnswer(path: string, body: Record<string, unknown>): unknown {
    if (path.endsWith('/prepare')) return { changed: body['force'] === true };
    return { state: path.endsWith('/cancel') ? 'cancelling' : 'idle' };
  }
  private async route(
    method: string,
    url: URL,
    body: Record<string, unknown>,
    headers: IncomingMessage['headers'],
  ): Promise<unknown> {
    const path = url.pathname;
    if (/^\/v1\/profiles\/[^/]+\/network(?:\/prepare|\/cancel)?$/.test(path))
      return this.networkAnswer(path, body);
    if (/^\/v1\/proxies\/[^/]+\/sessions\//.test(path))
      return { session: { reservation_id: body['operation_id'] } };
    if (path === '/v1/health') return { app: 'wily', version: '0.1.7', pid: 4242, future: true };
    if (path === '/openapi.json') return { openapi: '3.1.0', paths: {} };
    if (path === '/v1/auth/status')
      return { signed_in: this.signedIn, device_login: { state: this.loginState } };
    if (path === '/v1/auth/whoami') {
      if (!this.signedIn) throw apiError(401, 'auth_required', 'not signed in');
      return { user: { sub: 'u1', email: 'person@example.com' } };
    }
    if (path === '/v1/auth/device') {
      this.signedIn = false;
      return { user_code: 'ABCD', verification_uri: 'https://example.com/device' };
    }
    if (path === '/v1/auth/logout') {
      this.signedIn = false;
      return {};
    }
    if (this.isAppPath(path)) return this.appRoute(path);
    if (path.startsWith('/v1/proxies/surveys'))
      return { survey: { run_id: 'synthetic-survey', state: 'running' } };
    if (path.startsWith('/v1/proxies')) return this.proxyRoute(method, url, body);
    if (path.startsWith('/v1/profile-folders')) return this.folderRoute(method, url, body);
    if (path.startsWith('/v1/profiles')) return this.profileRoute(method, url, body, headers);
    throw apiError(404, 'not_found', 'missing');
  }
  private isAppPath(path: string): boolean {
    return (
      ['/v1/workspace', '/v1/cores', '/v1/devices', '/v1/profile-defaults'].includes(path) ||
      ['/v1/settings', '/v1/update', '/v1/devices/', '/v1/cores/'].some((prefix) =>
        path.startsWith(prefix),
      )
    );
  }
  private appRoute(path: string): unknown {
    if (path === '/v1/workspace')
      return { workspace: { name: 'Synthetic', usage: { profiles: { used: 0, limit: 3 } } } };
    if (path === '/v1/cores') return { cores: [] };
    if (path === '/v1/cores/refresh') return { cores: [] };
    if (path.endsWith('/changelog')) return { entries: ['Synthetic release'] };
    if (path.startsWith('/v1/settings')) return { settings: {} };
    if (path === '/v1/profile-defaults') return { defaults: { name_template: 'synthetic {n}' } };
    if (path.startsWith('/v1/update')) return { status: 'up_to_date' };
    if (path.startsWith('/v1/cores/')) return { core: { id: 'synthetic' } };
    return { devices: [] };
  }
  private proxyRoute(method: string, url: URL, body: Record<string, unknown>): unknown {
    const [, , , id, action] = url.pathname.split('/');
    const check = { status: 'ok', exit_ip: '203.0.113.7', exit_country: 'DE', latency_ms: 20 };
    if (id === 'check') return { check };
    if (id === 'check-local')
      return { report: { check_id: 'synthetic', summary: { origin: 'desktop' }, events: [] } };
    if (id === 'import')
      return { parsed: String(body['text']).split('\n').length, created: body['dry_run'] ? 0 : 2 };
    if (!id && method === 'GET') return { proxies: [...this.proxies.values()] };
    if (!id) {
      const p = { id: randomUUID(), ...body, future: true };
      this.proxies.set(p.id, p);
      return { proxy: p };
    }
    const p = this.proxies.get(id);
    if (!p) throw apiError(404, 'not_found', 'no proxy');
    if (action === 'check') {
      p['last_check'] = check;
      return { check };
    }
    if (action === 'check-local')
      return { report: { check_id: 'synthetic', summary: { origin: 'desktop' }, events: [] } };
    if (method === 'PATCH') Object.assign(p, body);
    if (method === 'DELETE') {
      this.proxies.delete(id);
      return {};
    }
    return { proxy: p };
  }
  private folderRoute(method: string, url: URL, body: Record<string, unknown>): unknown {
    if (method === 'GET') return { folders: [...this.folders.values()] };
    if (method === 'PATCH') {
      const f = this.folders.get(url.pathname.split('/')[3] ?? '');
      if (!f) throw apiError(404, 'not_found', 'no folder');
      f['name'] = body['name'];
      return { folder: f };
    }
    if (method === 'DELETE') {
      this.folders.delete(url.pathname.split('/')[3] ?? '');
      return {};
    }
    const f = { id: randomUUID(), name: body['name'] };
    this.folders.set(f.id, f);
    return { folder: f };
  }
  private async profileRoute(
    method: string,
    url: URL,
    body: Record<string, unknown>,
    headers: IncomingMessage['headers'],
  ): Promise<unknown> {
    const [, , , id, action] = url.pathname.split('/');
    if (id === 'import' || id === 'bulk' || id === 'batch')
      return this.profileCollectionRoute(id, body);
    if (!id && method === 'GET')
      return {
        profiles: [...this.profiles.values()].filter(
          (p) => Boolean(p['deleted_at']) === (url.searchParams.get('trash') === 'true'),
        ),
      };
    if (!id) {
      const p = { id: randomUUID(), name: 'Profile 1', state: 'stopped', version: 1, ...body };
      this.profiles.set(p.id, p);
      return { profile: p };
    }
    const p = this.profiles.get(id);
    if (!p) throw apiError(404, 'not_found', 'no profile');
    if (action === 'cookies' || action === 'snapshots' || action === 'state-access')
      return { cookies: [], removed: 1, snapshots: [{ id: 'synthetic-snapshot' }], access: [] };
    if (action === 'launch') return this.launch(p);
    if (action === 'stop') {
      p['state'] = 'stopped';
      return { profile: p };
    }
    if (action === 'proxy') return this.profileProxy(p);
    return this.profileMutation(method, action, p, body, headers);
  }
  private profileMutation(
    method: string,
    action: string | undefined,
    p: Row,
    body: Record<string, unknown>,
    headers: IncomingMessage['headers'],
  ): unknown {
    if (action === 'restore') p['deleted_at'] = null;
    if (action === 'clone') {
      const copy = { ...p, id: randomUUID(), name: `${String(p['name'])} (copy)` };
      this.profiles.set(copy.id, copy);
      return { profile: copy };
    }
    if (method === 'DELETE') p['deleted_at'] = '2026-12-02T00:00:00Z';
    if (method === 'PATCH') {
      if (headers['if-match'] && headers['if-match'] !== `"${String(p['version'])}"`)
        throw apiError(409, 'conflict', 'changed elsewhere');
      Object.assign(p, body, { version: Number(p['version']) + 1 });
    }
    return { profile: p, etag: `"${String(p['version'])}"` };
  }
  private profileCollectionRoute(id: string, body: Record<string, unknown>): unknown {
    if (id === 'bulk') return { changed: z.array(z.string()).parse(body['ids']).length };
    if (id === 'batch') return { profiles: [] };
    return { created: 0, rows: [] };
  }
  private profileProxy(p: Row): unknown {
    const proxy = this.proxies.get(String(p['proxy_id']));
    const running = p['state'] === 'running';
    return {
      profile_id: p.id,
      running,
      proxy: proxy
        ? {
            id: proxy.id,
            name: proxy['name'],
            proxy_server: running ? 'http://127.0.0.1:47001' : null,
            upstream: 'socks5://user-session123:secret@gate.example.com:1080',
          }
        : null,
    };
  }
  private async launch(p: Row): Promise<unknown> {
    if (p['state'] === 'running') throw apiError(409, 'conflict', 'already running');
    p['state'] = 'running';
    const server = createServer((_req, res) => {
      if (p['state'] !== 'running') {
        res.writeHead(404).end('{}');
        return;
      }
      res.end(
        JSON.stringify({ webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/browser/abc` }),
      );
    });
    const ws = new WebSocketServer({ server, path: '/devtools/browser/abc' });
    this.websockets.push(ws);
    this.browsers.push(server);
    ws.on('connection', (socket) =>
      socket.on('message', (data) => {
        const request = z
          .object({ method: z.string() })
          .parse(JSON.parse(z.instanceof(Buffer).parse(data).toString()));
        this.cdpMethods.push(request.method);
        if (!this.failStop) p['state'] = 'stopped';
        socket.close();
      }),
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('expected TCP address');
    const port = address.port;
    const dir = join(this.root, 'profiles', p.id);
    await mkdir(dir, { recursive: true });
    if (!this.omitDevtools)
      await writeFile(join(dir, 'DevToolsActivePort'), `${port}\n/devtools/browser/abc\n`);
    return {
      profile_id: p.id,
      core: 'chromium',
      launched: { pid: 777, executable: '/fake/chrome', user_data_dir: dir },
      warnings: [],
    };
  }
}
function apiError(status: number, code: string, message: string): object {
  return { status, code, message };
}
