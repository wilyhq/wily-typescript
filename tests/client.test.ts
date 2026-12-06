import { describe, expect, it } from 'vitest';
import { inspect } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AuthRequiredError,
  ConflictError,
  DeniedError,
  NotFoundError,
  UnavailableError,
  UnsupportedError,
  Wily,
  WilyError,
} from '../src/index.ts';
import { startupHint } from '../src/common/infrastructure/startup.ts';
import { FakeApp, doors } from './fake-app.ts';

const draft = {
  name: ' de-1 ',
  protocol: 'socks5',
  host: 'gate.example.net',
  port: 1080,
  username: 'a@b',
  password: 'p:/@',
  country: 'de',
} as const;
describe.each(doors)('%s real transport', (kind) => {
  it('survey launch, history, cancellation and exports use local run routes without saved proxy mutation', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    expect(
      await w.proxies.surveyStart({
        proxy_id: randomUUID(),
        method: 'fixed',
        sample_count: 1100,
        concurrency: 3,
      }),
    ).toMatchObject({ survey: { run_id: 'synthetic-survey' } });
    expect(fake.seen.at(-1)?.body).toMatchObject({ sample_count: 1100, concurrency: 3 });
    await w.proxies.surveys();
    await w.proxies.surveyGet('synthetic-survey');
    await w.proxies.surveyCancel('synthetic-survey');
    await w.proxies.surveyExport('synthetic-survey', 'csv');
    const before = fake.seen.length;
    await expect(
      w.proxies.surveyStart({ proxy_id: randomUUID(), method: 'provider_url' }),
    ).rejects.toThrow('Provider URL requires a saved proxy and confirmation');
    expect(fake.seen.length).toBe(before);
    await expect(
      w.proxies.surveyStart({
        proxy_id: randomUUID(),
        method: 'provider_url',
        confirmed: true,
        concurrency: 2,
      }),
    ).rejects.toThrow('Provider URL requires concurrency=1');
    expect(fake.seen.length).toBe(before);
  });
  it('network preparation, cancellation and session operations cross the local door', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    expect(await w.profiles.networkStatus('synthetic')).toEqual({ state: 'idle' });
    expect(await w.profiles.prepareNetwork('synthetic', { confirmed: true, force: true })).toEqual({
      changed: true,
    });
    expect(fake.seen.at(-1)?.body).toEqual({ confirmed: true, force: true });
    expect(await w.profiles.cancelNetwork('synthetic')).toEqual({ state: 'cancelling' });
    const operation_id = randomUUID();
    expect(
      await w.proxies.session('synthetic', {
        action: 'reserve',
        profile_id: randomUUID(),
        operation_id,
      }),
    ).toEqual({ session: { reservation_id: operation_id } });
  });
  it('discovery, health, auth, OpenAPI and resource disposal', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    expect(w.door.kind).toBe(
      kind === 'tcp' ? 'tcp' : process.platform === 'win32' ? 'named_pipe' : 'unix_socket',
    );
    expect((await w.app.health()).version).toBe('0.1.7');
    expect(await w.app.whoami()).toMatchObject({ email: 'person@example.com' });
    expect(await w.app.authStatus()).toMatchObject({ signed_in: true });
    expect(await w.app.openapi()).toMatchObject({ openapi: '3.1.0' });
    expect((await w.app.workspace())['name']).toBe('Synthetic');
    expect(await w.app.coreChangelog('wily-test')).toEqual(['Synthetic release']);
    expect((await w.app.cores())['cores']).toEqual([]);
    expect((await w.app.settings())['settings']).toEqual({});
    expect((await w.app.devices())['devices']).toEqual([]);
    expect((await w.app.refreshCores())['cores']).toEqual([]);
    expect((await w.app.coreStatus('synthetic'))['core']).toEqual({ id: 'synthetic' });
    expect((await w.app.launchCore('synthetic'))['core']).toEqual({ id: 'synthetic' });
    expect((await w.app.checkUpdate())['status']).toBe('up_to_date');
    expect((await w.app.renameDevice('synthetic', 'Test'))['devices']).toEqual([]);
    await w.app.setSetting('theme', 'light');
    expect(fake.seen.at(-1)?.method).toBe('PUT');
    await w.app.setSetting('theme', null);
    expect(fake.seen.at(-1)?.method).toBe('DELETE');
    expect(inspect(w.door)).not.toContain(fake.token);
    expect(JSON.stringify(w.door)).not.toContain(fake.token);
    await w.app.logout();
    await expect(w.app.whoami()).rejects.toBeInstanceOf(AuthRequiredError);
    expect(await w.app.loginDevice()).toMatchObject({ user_code: 'ABCD', expires_in: 600 });
    fake.signedIn = true;
    expect((await w.app.waitSignedIn()).signed_in).toBe(true);
  });
  it('proxy CRUD, checks, validation before I/O, secrets and dry-run import', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    let p = await w.proxies.create(draft);
    expect(p.country).toBe('DE');
    expect(p.name).toBe('de-1');
    expect(p.alive).toBeNull();
    expect(p.url()).toBe('socks5://a%40b:p%3A%2F%40@gate.example.net:1080');
    expect(p.url({ withCredentials: false })).not.toContain('@');
    expect(inspect(p)).not.toContain(draft.password);
    expect(JSON.stringify(p)).not.toContain(draft.password);
    expect((await w.proxies.get(p.id)).id).toBe(p.id);
    expect((await w.proxies.find(p.name)).id).toBe(p.id);
    expect((await w.proxies.list()).length).toBe(1);
    expect((await w.proxies.checkDraft(draft)).ok).toBe(true);
    expect((await w.proxies.checkDraftLocal(draft))['report']).toMatchObject({
      check_id: 'synthetic',
    });
    expect(fake.seen.at(-1)?.path).toBe('/v1/proxies/check-local');
    expect((await w.proxies.checkLocal(p.id))['report']).toMatchObject({
      summary: { origin: 'desktop' },
    });
    expect(p.has_rotate_url).toBe(false);
    expect((await w.proxies.check(p.id)).exit_ip).toBe('203.0.113.7');
    expect((await w.proxies.get(p.id)).alive).toBe(true);
    p = await w.proxies.update(p.id, { notes: 'changed', password: null });
    expect(fake.seen.at(-1)?.body).toEqual({ notes: 'changed', password: null });
    expect(p.notes).toBe('changed');
    const requests = fake.seen.length;
    await expect(w.proxies.create({ ...draft, port: 0 })).rejects.toThrow('port');
    const invalid = { ...draft, typo: true };
    await expect(w.proxies.create(invalid)).rejects.toThrow('typo');
    expect(fake.seen.length).toBe(requests);
    expect(await w.proxies.importText('a\nb')).toEqual({ parsed: 2, created: 0 });
    expect(await w.proxies.importText('a\nb', { dryRun: false })).toEqual({
      parsed: 2,
      created: 2,
    });
    const templated = await w.proxies.create({ ...draft, username: 'user-{session}' });
    expect(() => templated.url()).toThrow('profiles.proxy');
    expect(templated.url({ withCredentials: false })).not.toContain('{session}');
    await expect(w.proxies.find('de-1')).rejects.toBeInstanceOf(NotFoundError);
    await w.proxies.delete(p.id);
    await expect(w.proxies.get(p.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it('profiles, partial updates, ETag conflicts, filters, folders, clone/trash/restore', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    const f = await w.profiles.createFolder(' Folder ');
    expect((await w.profiles.folders())[0]?.name).toBe('Folder');
    const p = await w.profiles.create({ name: 'shop', folder_id: f.id, tags: ['de'] });
    const current = await w.profiles.get(p.id);
    expect(current.running).toBe(false);
    expect(current.trashed).toBe(false);
    expect((await w.profiles.find('shop')).id).toBe(p.id);
    const updated = await w.profiles.update(current, { notes: 'x', proxy_id: null });
    expect(updated.notes).toBe('x');
    expect(fake.seen.at(-1)?.body).toEqual({ notes: 'x', proxy_id: null });
    expect(fake.seen.at(-1)?.headers['if-match']).toBe('"1"');
    const stored = await w.profiles.update(updated, { core: 'wily-159-test', local: true });
    expect(stored.core).toBe('wily-159-test');
    expect(stored.local).toBe(true);
    expect(fake.seen.at(-1)?.body).toEqual({ core: 'wily-159-test', local: true });
    expect(fake.seen.at(-1)?.headers['if-match']).toBe('"2"');
    expect((await w.profiles.update(stored, { local: false })).local).toBe(false);
    const withLanguages = await w.profiles.update(await w.profiles.get(p.id), {
      languages: ['ru-RU', 'de-DE'],
    });
    expect(withLanguages.languages).toEqual(['ru-RU', 'de-DE']);
    expect((await w.profiles.update(withLanguages, { languages: null })).languages).toBeNull();
    expect((await w.profiles.cookies(p.id))['cookies']).toEqual([]);
    expect((await w.profiles.exportCookies(p.id))['cookies']).toEqual([]);
    expect(
      (
        await w.profiles.importCookies(p.id, [
          { name: 'synthetic', domain: 'example.com', value: 'x' },
        ])
      )['removed'],
    ).toBe(1);
    expect(
      (await w.profiles.deleteCookies(p.id, [{ name: 'synthetic', domain: 'example.com' }]))[
        'removed'
      ],
    ).toBe(1);
    expect((await w.profiles.clearCookies(p.id))['removed']).toBe(1);
    expect((await w.profiles.snapshots(p.id))['snapshots']).toBeDefined();
    await w.profiles.restoreSnapshot(p.id, 'synthetic-snapshot');
    expect((await w.profiles.stateAccess(p.id))['access']).toEqual([]);
    expect((await w.profiles.importText('name\nsynthetic'))['created']).toBe(0);
    expect((await w.profiles.batch({ count: 2, prefix: 'Synthetic' }))['profiles']).toEqual([]);
    expect((await w.profiles.defaults())['defaults']).toEqual({ name_template: 'synthetic {n}' });
    expect((await w.profiles.setDefaults({ name_template: 'Test {n}' }))['defaults']).toBeDefined();
    expect((await w.profiles.stopById(p.id))['profile']).toBeDefined();
    expect((await w.profiles.bulk('move', [p.id], { folder_id: null }))['changed']).toBe(1);
    expect((await w.profiles.renameFolder(f.id, 'Renamed')).name).toBe('Renamed');
    await expect(w.profiles.update(current, { notes: 'stale' })).rejects.toBeInstanceOf(
      ConflictError,
    );
    await w.profiles.update(p.id, { pinned: true });
    expect(fake.seen.at(-1)?.headers['if-match']).toBeUndefined();
    expect((await w.profiles.list({ trash: false, q: 'shop', tag: 'de' })).length).toBe(1);
    const copy = await w.profiles.clone(p.id);
    await w.profiles.delete(copy.id);
    expect((await w.profiles.get(copy.id)).trashed).toBe(true);
    expect((await w.profiles.list({ trash: true }))[0]?.id).toBe(copy.id);
    expect((await w.profiles.restore(copy.id)).trashed).toBe(false);
    await expect(w.profiles.find('missing')).rejects.toBeInstanceOf(NotFoundError);
    await w.profiles.create({ name: 'shop' });
    await expect(w.profiles.find('shop')).rejects.toBeInstanceOf(NotFoundError);
    await w.profiles.deleteFolder(f.id);
    expect(await w.profiles.folders()).toEqual([]);
    await expect(w.profiles.createFolder(' ')).rejects.toThrow('Too small');
  });
  it('launch, attach, server-resolved proxy, real WebSocket stop and callback cleanup', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    const proxy = await w.proxies.create(draft);
    const p = await w.profiles.create({ proxy_id: proxy.id });
    const view = await w.profiles.proxy(p.id);
    expect(view?.upstream).toContain('session123');
    expect(inspect(view)).not.toContain('secret');
    expect(JSON.stringify(view)).not.toContain('secret');
    expect(view?.proxy_server).toBeNull();
    const launch = await w.profiles.launch(p.id);
    const devtools = await w.profiles.devtools(launch);
    expect(devtools.httpUrl).toContain('127.0.0.1');
    const attached = await w.profiles.attach(p.id);
    expect(attached.devtools).toEqual(devtools);
    expect((await w.profiles.proxy(p.id))?.proxy_server).toContain('47001');
    await expect(w.profiles.launch(p.id)).rejects.toBeInstanceOf(ConflictError);
    expect((await w.profiles.stop(attached)).running).toBe(false);
    await expect(w.profiles.attach(p.id)).rejects.toBeInstanceOf(ConflictError);
    const failure = new Error('work failed');
    await expect(
      w.profiles.running(p.id, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect((await w.profiles.get(p.id)).running).toBe(false);
    expect(await w.profiles.running(p.id, async (d) => d.port)).toBeGreaterThan(0);
    expect(fake.cdpMethods).toEqual(['Browser.close', 'Browser.close', 'Browser.close']);
    const plain = await w.profiles.create();
    expect(await w.profiles.proxy(plain.id)).toBeNull();
    await expect(w.profiles.proxy(randomUUID())).rejects.toBeInstanceOf(NotFoundError);
    await expect(w.profiles.attach('../escape')).rejects.toThrow('UUID');
  });
  it('large multi-chunk responses arrive whole', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    for (let i = 0; i < 400; i++) {
      const id = randomUUID();
      fake.profiles.set(id, { id, name: `p${i}`, notes: 'x'.repeat(1000) });
    }
    const profiles = await w.profiles.list();
    expect(profiles).toHaveLength(400);
    expect(profiles.at(-1)?.notes).toHaveLength(1000);
  });
});

it('explicit transports and options, missing/invalid discovery and a dead app', async () => {
  await using fake = await FakeApp.start('tcp');
  await using explicit = await Wily.connect({ port: fake.port, token: fake.token });
  expect((await explicit.app.health()).app).toBe('wily');
  await using wrong = await Wily.connect({ port: fake.port, token: 'wrong' });
  await expect(wrong.app.health()).rejects.toBeInstanceOf(AuthRequiredError);
  await expect(Wily.connect({ port: fake.port })).rejects.toThrow('token');
  await expect(Wily.connect({ socket: 'x', port: 10, token: 't' })).rejects.toThrow('not both');
  await expect(Wily.connect({ token: 't' })).rejects.toThrow('explicit TCP');
  await expect(Wily.connect({ dataDir: join(fake.root, 'missing') })).rejects.toThrow(
    startupHint(),
  );
  for (const content of ['{', '{"port":0}', '{}']) {
    await writeFile(join(fake.root, 'desktop.json'), content);
    await expect(fake.connect()).rejects.toBeInstanceOf(UnavailableError);
  }
  await using dead = await Wily.connect({ port: 1, token: 't', timeoutMs: 5000 });
  await expect(dead.app.health()).rejects.toThrow(startupHint());
  await using ipcFake = await FakeApp.start('ipc');
  await using ipc = await Wily.connect({ socket: ipcFake.socket });
  expect((await ipc.app.health()).app).toBe('wily');
});

it.each([
  [401, '', AuthRequiredError],
  [403, '', WilyError],
  [404, '', NotFoundError],
  [500, 'not-json-sensitive', WilyError],
  [200, '[]', WilyError],
  [200, 'broken', WilyError],
  [302, '', WilyError],
])('HTTP %s and malformed bodies have stable errors', async (status, text, ErrorClass) => {
  await using fake = await FakeApp.start('tcp');
  await using w = await fake.connect();
  fake.raw = { status, text };
  await expect(w.app.health()).rejects.toBeInstanceOf(ErrorClass);
});
it('older app features and deadline errors', async () => {
  await using fake = await FakeApp.start('tcp');
  await using w = await fake.connect();
  fake.raw = { status: 404, text: '' };
  await expect(w.app.openapi()).rejects.toBeInstanceOf(UnsupportedError);
  await expect(w.profiles.proxy('p')).rejects.toBeInstanceOf(UnsupportedError);
  fake.raw = undefined;
  fake.delayMs = 100;
  await using shortDeadline = await fake.connect(20);
  await expect(shortDeadline.app.health()).rejects.toBeInstanceOf(UnavailableError);
});
it('device login denial and cancellation', async () => {
  await using fake = await FakeApp.start('tcp');
  await using w = await fake.connect();
  fake.signedIn = false;
  fake.loginState = 'denied';
  await expect(w.app.waitSignedIn()).rejects.toBeInstanceOf(DeniedError);
  fake.loginState = 'pending';
  const c = new AbortController();
  c.abort(new Error('cancelled'));
  await expect(w.app.waitSignedIn({ signal: c.signal })).rejects.toThrow('cancelled');
});

it.each([
  ['darwin', 'open -a wily'],
  ['win32', 'Start'],
  ['linux', 'wily serve'],
])('startup hint for %s', (platform, action) => {
  expect(startupHint(platform)).toContain(action);
});
describe.each(doors)('%s launch recovery', (kind) => {
  it('only adds installation steps to missing-core conflicts', async () => {
    await using fake = await FakeApp.start(kind);
    await using w = await fake.connect();
    for (const [message, expected] of [
      [
        'no browser core is installed for this machine (the profile asks for `auto`)',
        /wily --local cores install <id>/,
      ],
      ['already running', /^already running$/],
    ] as const) {
      fake.raw = { status: 409, text: JSON.stringify({ error: { code: 'conflict', message } }) };
      const launch = w.profiles.launch('test');
      await expect(launch).rejects.toMatchObject({ name: 'ConflictError', status: 409 });
      await expect(launch).rejects.toThrow(expected);
    }
  });
});
