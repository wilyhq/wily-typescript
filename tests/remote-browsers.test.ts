import { describe, expect, it } from 'vitest';
import { inspect } from 'node:util';
import {
  AuthRequiredError,
  ConflictError,
  LimitError,
  NetworkError,
  NotFoundError,
  RemoteBrowsers,
  UnavailableError,
  UsageError,
  browserRequestSchema,
} from '../src/index.ts';
import type { RemoteBrowser } from '../src/index.ts';
import { FakeServer, KEY } from './fake-server.ts';

async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of items) out.push(item);
  return out;
}

describe('RemoteBrowsers against a fake wily server over real HTTP', () => {
  it('create waits until running and keeps the URLs out of inspection and JSON', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    const browser = await remote.create({ timeout_s: 120, metadata: { job: 'test' } });
    expect(browser.status).toBe('running');
    expect([browser.running, browser.live, browser.ended]).toEqual([true, true, false]);
    const token = fake.tokens.get(browser.id) ?? 'missing';
    expect(browser.connect_url).toContain(token);
    expect(browser.live_url).toContain(token);
    expect(fake.seen[0]).toEqual({
      method: 'POST',
      path: '/api/v1/browsers',
      body: { timeout_s: 120, metadata: { job: 'test' } },
    });
    expect(inspect(browser)).not.toContain(token);
    expect(JSON.stringify(browser)).not.toContain(token);
    expect(inspect(remote, { showHidden: true })).not.toContain(KEY);
  });

  it('wait: false returns it pending; get has no connect_url', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    const pending = await remote.create({}, { wait: false });
    expect(pending.status).toBe('pending');
    const running = await remote.waitRunning(pending.id);
    expect(running.running).toBe(true);
    expect(() => running.connect_url).toThrow('reconnect');
  });

  it('session closes on the way out, by an error too; close can wait for the end', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    let seen: RemoteBrowser | undefined;
    await expect(
      remote.session({}, async (b) => {
        seen = b;
        throw new Error('work failed');
      }),
    ).rejects.toThrow('work failed');
    expect(fake.browsers.get(seen?.id ?? '')?.status).toBe('releasing');
    const ended = await remote.close(seen?.id ?? '', { wait: true });
    expect(ended?.end_reason).toBe('released');
    expect(await remote.session({}, async (b) => b.status)).toBe('running');
  });

  it('a browser that fails to start throws and is closed', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    fake.startFails = true;
    await expect(remote.create()).rejects.toThrow(UnavailableError);
    expect(fake.seen.at(-1)?.method).toBe('DELETE');
  });

  it('the concurrent limit is a LimitError with the server details', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    await remote.create();
    await remote.create();
    const error = await remote.create().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LimitError);
    expect(error).toMatchObject({
      status: 429,
      reason: 'browser_limit',
      details: { kind: 'browsers_concurrent' },
    });
    expect(error).toHaveProperty('message', expect.stringContaining('close one'));
  });

  it('list walks every page; closeAll skips those closing', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    const first = await remote.create();
    const second = await remote.create();
    await remote.close(first.id);
    expect(await collect(remote.list(undefined, { pageSize: 1 }))).toHaveLength(2);
    expect((await collect(remote.list('running'))).map((b) => b.id)).toEqual([second.id]);
    expect(await remote.closeAll()).toEqual([second.id]);
    expect((await remote.usage()).concurrent.used).toBe(2);
    await remote.get(first.id);
    await remote.get(second.id);
    expect((await remote.usage()).concurrent.used).toBe(0);
  });

  it('extend, reconnect, pages, navigations and their refusals', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    const browser = await remote.create({ timeout_s: 600 });
    expect((await remote.extend(browser.id, 300)).timeout_s).toBe(900);
    const error = await remote.extend(browser.id, 1200).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error).toMatchObject({ reason: 'browser_timeout_limit', details: { left_s: 900 } });
    const connection = await remote.reconnect(browser.id);
    expect(connection.connect_url).not.toBe(browser.connect_url);
    expect(inspect(connection)).not.toContain('wily_ct_');
    expect((await remote.pages(browser.id))[0]?.title).toBe('Example Domain');
    const navigations = await collect(remote.navigations(browser.id, { pageSize: 2 }));
    expect(navigations.map((n) => n.host)).toEqual(['example.com', 'example.org', 'bank.example']);
    await remote.close(browser.id);
    await expect(remote.pages(browser.id)).rejects.toThrow(ConflictError);
    await expect(remote.get('nope')).rejects.toThrow(NotFoundError);
  });

  it('a profile is sent; bad requests fail before sending', async () => {
    await using fake = await FakeServer.start();
    await using remote = fake.client();
    fake.profiles.add('p-1');
    const worn = await remote.create({ profile_id: 'p-1', persist_profile: true });
    expect([worn.profile_id, worn.persist_profile]).toEqual(['p-1', true]);
    await expect(remote.create({ profile_id: 'p-2' })).rejects.toThrow(NotFoundError);
    const before = fake.seen.length;
    for (const bad of [
      { timeout_s: 10 },
      { viewport: { width: 0, height: 600 } },
      { metadata: { blob: 'x'.repeat(5000) } },
      { persist_profile: true },
      { proxy_id: 'p', proxy_url: 'socks5://proxy.example.com:1080' },
      { os: 'macos', profile_id: 'p' },
    ])
      expect(browserRequestSchema.safeParse(bad).success).toBe(false);
    await expect(remote.create({ timeout_s: 10 })).rejects.toThrow(/60/);
    expect(fake.seen.length).toBe(before);
  });

  it('key: wrong is AuthRequiredError, missing is UsageError, from the environment works', async () => {
    await using fake = await FakeServer.start();
    await using wrong = fake.client('wily_sk_wrong');
    await expect(wrong.usage()).rejects.toThrow(AuthRequiredError);
    const saved = { key: process.env['WILY_API_KEY'], url: process.env['WILY_API_URL'] };
    try {
      delete process.env['WILY_API_KEY'];
      expect(() => new RemoteBrowsers()).toThrow(UsageError);
      process.env['WILY_API_KEY'] = KEY;
      process.env['WILY_API_URL'] = fake.url;
      await using remote = new RemoteBrowsers();
      expect(remote.baseUrl).toBe(fake.url);
      expect((await remote.usage()).concurrent.limit).toBe(2);
    } finally {
      for (const [name, value] of [
        ['WILY_API_KEY', saved.key],
        ['WILY_API_URL', saved.url],
      ] as const)
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    }
  });

  it('an unreachable server is a NetworkError', async () => {
    await using remote = new RemoteBrowsers({ apiKey: KEY, baseUrl: 'http://127.0.0.1:9' });
    await expect(remote.usage()).rejects.toThrow(NetworkError);
  });
});
