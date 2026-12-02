import { expect, it, vi } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { LocalBrowser } from '../src/profiles/infrastructure/browser.ts';
import { Profiles } from '../src/profiles/application.ts';
import { App } from '../src/app/application.ts';
import { HttpApi } from '../src/common/infrastructure/http.ts';
import { devToolsSchema, launchSchema } from '../src/profiles/domain.ts';
import type { Clock, LocalApi } from '../src/common/ports.ts';
import type { BrowserHost } from '../src/profiles/ports.ts';
import { DeniedError, UnavailableError, WilyError } from '../src/common/errors.ts';
import { FakeApp } from './fake-app.ts';

const devtools = devToolsSchema.parse({ port: 9222, browser_path: '/devtools/browser/abc' });
const launch = launchSchema.parse({
  profile_id: 'p',
  core: 'core',
  pid: 1,
  executable: '/chrome',
  user_data_dir: '/data',
});
function setup(): { profiles: Profiles; browser: BrowserHost; clock: Clock; api: LocalApi } {
  let time = 0;
  const clock: Clock = {
    now: () => time,
    sleep: vi.fn<Clock['sleep']>(async (ms) => {
      time += ms;
    }),
  };
  const browser: BrowserHost = {
    userDataDir: () => '/data',
    readDevTools: vi.fn<BrowserHost['readDevTools']>(async () => null),
    alive: vi.fn<BrowserHost['alive']>(async () => false),
    close: vi.fn<BrowserHost['close']>(async () => {}),
    findProcess: vi.fn<BrowserHost['findProcess']>(async () => null),
  };
  const api: LocalApi = {
    call: vi.fn<LocalApi['call']>(async () => ({
      profile: { id: 'p', name: 'p', state: 'running' },
    })),
  };
  return { profiles: new Profiles(api, browser, clock), browser, clock, api };
}
it('DevTools timeout, delayed port, stop timeout, cancellation and no-browser stop', async () => {
  const { profiles, browser, api } = setup();
  await expect(profiles.devtools(launch, { timeoutMs: 20, intervalMs: 5 })).rejects.toBeInstanceOf(
    UnavailableError,
  );
  vi.mocked(browser.readDevTools).mockResolvedValueOnce(null).mockResolvedValue(devtools);
  expect(await profiles.devtools(launch)).toEqual(devtools);
  await expect(profiles.stop(launch, { timeoutMs: 20, intervalMs: 5 })).rejects.toBeInstanceOf(
    UnavailableError,
  );
  vi.mocked(api.call).mockResolvedValue({ profile: { id: 'p', name: 'p' } });
  expect((await profiles.stop(launch)).running).toBe(false);
  const signal = AbortSignal.abort(new Error('cancelled'));
  await expect(profiles.devtools(launch, { signal })).rejects.toThrow('cancelled');
  await expect(profiles.stop(launch, { signal })).rejects.toThrow('cancelled');
});
it('cleanup runs after CDP discovery fails; both failures are preserved', async () => {
  const { profiles, api } = setup();
  vi.mocked(api.call).mockImplementation(async (method) =>
    method === 'POST' ? { ...launch } : { profile: { id: 'p', name: 'p' } },
  );
  await expect(profiles.running('p', async () => 1, { timeoutMs: 5 })).rejects.toBeInstanceOf(
    UnavailableError,
  );
  vi.mocked(api.call).mockImplementation(async (method) =>
    method === 'POST' ? { ...launch } : { profile: { id: 'p', name: 'p', state: 'running' } },
  );
  await expect(profiles.running('p', async () => 1, { timeoutMs: 5 })).rejects.toBeInstanceOf(
    AggregateError,
  );
});
it('a real running callback cleans up even after cancellation', async () => {
  await using fake = await FakeApp.start('ipc');
  await using w = await fake.connect();
  const p = await w.profiles.create();
  const c = new AbortController();
  await expect(
    w.profiles.running(
      p.id,
      async () => {
        c.abort();
        throw new Error('cancelled work');
      },
      { signal: c.signal },
    ),
  ).rejects.toThrow('cancelled work');
  expect((await w.profiles.get(p.id)).running).toBe(false);
});
it('partial, malformed and stale DevTools files are not treated as running browsers', async () => {
  await using fake = await FakeApp.start('tcp');
  const browser = new LocalBrowser(fake.root);
  const dir = browser.userDataDir('p');
  expect(await browser.readDevTools(dir)).toBeNull();
  await mkdir(dir, { recursive: true });
  for (const content of [
    '9222',
    'bad\n/devtools/browser/abc',
    '99999\n/devtools/browser/abc',
    '9222\nhttps://evil',
    '9222\n/devtools/browser/abc/../../secret',
  ]) {
    await writeFile(join(dir, 'DevToolsActivePort'), content);
    expect(await browser.readDevTools(dir)).toBeNull();
  }
  await writeFile(join(dir, 'DevToolsActivePort'), '9222\r\n/devtools/browser/abc\r\n');
  expect(await browser.readDevTools(dir)).toEqual(devtools);
  expect(await browser.alive(devtools)).toBe(false);
  expect(await browser.findProcess('/a-directory-that-does-not-exist')).toBeNull();
});
it('request cancellation is preserved and empty successful bodies are allowed', async () => {
  await using fake = await FakeApp.start('tcp');
  const api = new HttpApi({ kind: 'tcp', address: `127.0.0.1:${fake.port}`, token: fake.token });
  try {
    const reason = new Error('cancelled');
    await expect(api.call('GET', '/v1/health', { signal: AbortSignal.abort(reason) })).rejects.toBe(
      reason,
    );
    fake.raw = { status: 204, text: '' };
    expect(await api.call('DELETE', '/v1/proxies/p')).toEqual({});
    fake.raw = { status: 500, text: '{"error":{"code":"unknown"}}' };
    await expect(api.call('GET', '/x')).rejects.toBeInstanceOf(WilyError);
  } finally {
    await api.close();
  }
});
it('app polling uses the injected clock and propagates non-feature errors', async () => {
  const { api, clock } = setup();
  const app = new App(api, clock);
  vi.mocked(api.call).mockResolvedValue({ signed_in: false });
  await expect(app.waitSignedIn({ timeoutMs: 10, intervalMs: 5 })).rejects.toBeInstanceOf(
    DeniedError,
  );
  vi.mocked(api.call).mockResolvedValue({ email: 'person@example.com' });
  expect((await app.whoami()).email).toBe('person@example.com');
  vi.mocked(api.call).mockRejectedValue(new Error('other'));
  await expect(app.openapi()).rejects.toThrow('other');
  // Verify a separate instance with the failing port.
  const failing = new Profiles(api, setup().browser, clock);
  await expect(failing.proxy('p')).rejects.toThrow('other');
});
it('finds a real process with a spaced profile path and reads its proxy switch', async () => {
  await using fake = await FakeApp.start('tcp');
  const directory = join(fake.root, 'profile with spaces');
  const child = spawn(
    process.execPath,
    [
      '-e',
      'setInterval(() => {}, 1000)',
      '--',
      `--user-data-dir=${directory}`,
      '--proxy-server=http://127.0.0.1:47001',
    ],
    { stdio: 'ignore' },
  );
  await once(child, 'spawn');
  try {
    const found = await new LocalBrowser(fake.root).findProcess(directory);
    expect(found).toEqual({ pid: child.pid, proxyServer: 'http://127.0.0.1:47001' });
  } finally {
    const exit = once(child, 'exit');
    child.kill();
    await exit;
  }
}, 15_000);
it('wait options are validated before launching or polling', async () => {
  const { profiles, api, clock } = setup();
  await expect(profiles.running('p', async () => 1, { timeoutMs: -1 })).rejects.toThrow(
    'timeoutMs',
  );
  await expect(new App(api, clock).waitSignedIn({ intervalMs: 0 })).rejects.toThrow('intervalMs');
  expect(api.call).not.toHaveBeenCalled();
});
