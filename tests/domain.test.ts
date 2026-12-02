import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  proxyDraftSchema,
  proxyChangesSchema,
  profileDraftSchema,
  profileChangesSchema,
  profileFilterSchema,
} from '../src/index.ts';
import type { ProxyDraft, ProfileDraft, Wily, DevTools } from '../src/index.ts';
import { proxySchema, proxyCheckSchema } from '../src/proxies/domain.ts';
import { profileSchema } from '../src/profiles/domain.ts';
import { dataDir, socketDoor } from '../src/common/infrastructure/discovery.ts';
import { errorFor, WilyError } from '../src/common/errors.ts';
import { readSwitch } from '../src/profiles/infrastructure/browser.ts';
import { parseWindowsProcesses } from '../src/profiles/infrastructure/processes.ts';

const draft = { name: 'proxy', protocol: 'http', host: 'example.com', port: 80 };
describe('DTO validation', () => {
  it.each([
    { port: 0 },
    { port: 65536 },
    { port: 1.5 },
    { port: '80' },
    { name: ' ' },
    { protocol: 'ftp' },
    { host: 'http://example.com' },
    { host: 'a b' },
    { country: 'Germany' },
    { kind: 'bad' },
    { rotate_url: 'file:///secret' },
    { password: 'x'.repeat(1001) },
    { typo: true },
  ])('refuses invalid proxy %j', (invalid) => {
    expect(proxyDraftSchema.safeParse({ ...draft, ...invalid }).success).toBe(false);
  });
  it('single source of types, defaults and partial fields', () => {
    expectTypeOf<ProxyDraft['protocol']>().toEqualTypeOf<'http' | 'https' | 'socks5'>();
    expectTypeOf<ProfileDraft['os']>().toEqualTypeOf<
      'macos' | 'windows11' | 'windows10' | 'linux' | null | undefined
    >();
    expectTypeOf<Wily['profiles']['devtools']>().returns.toEqualTypeOf<Promise<DevTools>>();
    // @ts-expect-error a port is a number, not a string
    const invalid: ProxyDraft = { ...draft, protocol: 'http', port: '80' };
    expect(proxyDraftSchema.safeParse(invalid).success).toBe(false);
    expect(proxyChangesSchema.parse({ notes: 'x', password: null })).toEqual({
      notes: 'x',
      password: null,
    });
    expect(profileChangesSchema.parse({ proxy_id: null, pinned: false })).toEqual({
      proxy_id: null,
      pinned: false,
    });
    expect(profileDraftSchema.parse({})).toEqual({});
    expect(profileFilterSchema.parse({ trash: false })).toEqual({ trash: false });
  });
  it.each([
    '--remote-debugging-port=9222',
    '--REMOTE-DEBUGGING-PORT=9222',
    '--user-data-dir=/tmp',
    '--no-sandbox',
    '--proxy-server=http://bad',
    '--headless',
    '--load-extension=a',
    '--lang=en',
    '--user-agent=bot',
    '--disable-web-security',
    'not-a-switch',
  ])('refuses unsafe launch argument %s', (arg) => {
    expect(profileDraftSchema.safeParse({ launch_args: [arg] }).success).toBe(false);
  });
  it.each([
    { os: 'android' },
    { webrtc: 'unsafe' },
    { folder_id: '../bad' },
    { proxy_id: 'bad' },
    { start_url: 'javascript:alert(1)' },
    { locale: 'EN_US' },
    { timezone: '../bad' },
    { launch_args: Array.from({ length: 51 }, () => '--start-maximized') },
    { bookmarks: Array.from({ length: 501 }, () => ({ url: 'https://example.com' })) },
    { tags: [''] },
    { typo: true },
  ])('refuses invalid profile %j', (input) => {
    expect(profileDraftSchema.safeParse(input).success).toBe(false);
  });
  it('valid fields normalize and output models accept future fields', () => {
    expect(
      profileDraftSchema.parse({
        name: ' shop ',
        os: 'windows11',
        webrtc: 'proxy',
        timezone: 'Etc/GMT+2',
        locale: 'de-DE',
        launch_args: ['--start-maximized'],
        start_url: 'https://wily.bot',
        bookmarks: [{ url: 'https://wily.bot' }],
      }),
    ).toMatchObject({ name: 'shop' });
    const p = proxySchema.parse({
      ...draft,
      id: 'p',
      username: null,
      password: null,
      future: true,
    });
    expect(p.url()).toBe('http://example.com:80');
    expect(Object.isFrozen(p)).toBe(true);
    expect(proxyCheckSchema.parse({ status: 'failed' }).ok).toBe(false);
    expect(
      profileSchema.parse({
        id: 'p',
        name: 'p',
        state: 'running',
        deleted_at: 'date',
        future: true,
      }),
    ).toMatchObject({ running: true, trashed: true });
  });
});
it.each([
  ['darwin', {}, '/home/me', '/home/me/Library/Application Support/bot.wily.wily'],
  [
    'win32',
    { APPDATA: 'C:\\Users\\me\\AppData\\Roaming' },
    'C:\\Users\\me',
    'C:\\Users\\me\\AppData\\Roaming\\wily\\wily\\data',
  ],
  ['win32', {}, 'C:\\Users\\me', 'C:\\Users\\me\\AppData\\Roaming\\wily\\wily\\data'],
  ['linux', {}, '/home/me', '/home/me/.local/share/wily'],
  ['linux', { XDG_DATA_HOME: '/xdg' }, '/home/me', '/xdg/wily'],
  ['linux', { XDG_DATA_HOME: 'relative' }, '/home/me', '/home/me/.local/share/wily'],
  ['linux', { WILY_DATA_DIR: '/moved' }, '/home/me', '/moved'],
])('data directory on %s', (platform, env, home, expected) => {
  expect(dataDir(platform, env, home)).toBe(expected);
});
it('pipe names, CLI error mapping and unknown error codes', () => {
  expect(socketDoor('\\\\.\\pipe\\wily').kind).toBe('named_pipe');
  expect(socketDoor('//./pipe/wily').kind).toBe('named_pipe');
  expect(socketDoor('/tmp/wily.sock').kind).toBe('unix_socket');
  const codes = [
    'usage',
    'auth_required',
    'network',
    'not_found',
    'conflict',
    'denied',
    'unsupported',
    'unavailable',
    'lease_required',
  ];
  for (const [i, code] of codes.entries()) {
    const e = errorFor(code, 'message', 409);
    expect(e.code).toBe(code);
    expect(e.exitCode).toBe(i + 2);
    expect(e.status).toBe(409);
  }
  expect(errorFor('future_error', 'message', 500)).toBeInstanceOf(WilyError);
});
it.each([
  [
    'chrome --user-data-dir=/data/profile --proxy-server=http://localhost:80',
    'user-data-dir',
    '/data/profile',
  ],
  [
    'chrome --user-data-dir="/data with spaces/profile" --x',
    'user-data-dir',
    '/data with spaces/profile',
  ],
  [
    'chrome --user-data-dir=/data with spaces/profile --proxy-server=http://localhost:80',
    'user-data-dir',
    '/data with spaces/profile',
  ],
  [
    'chrome "--user-data-dir=C:\\Data with spaces\\profile" --x',
    'user-data-dir',
    'C:\\Data with spaces\\profile',
  ],
  ['chrome --type=renderer', 'type', 'renderer'],
  ['chrome --nothing', 'proxy-server', null],
])('process switch parsing: %s', (cmd, name, expected) => {
  expect(readSwitch(cmd, name)).toBe(expected);
});
it('Windows CIM process JSON handles inaccessible command lines and singleton output', () => {
  expect(parseWindowsProcesses('[{"ProcessId":1,"ParentProcessId":0,"CommandLine":null}]')).toEqual(
    [{ pid: 1, ppid: 0, cmd: '' }],
  );
  expect(
    parseWindowsProcesses('{"ProcessId":2,"ParentProcessId":1,"CommandLine":"chrome"}'),
  ).toEqual([{ pid: 2, ppid: 1, cmd: 'chrome' }]);
});
