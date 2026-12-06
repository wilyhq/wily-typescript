import { z } from 'zod';
import { nameSchema, jsonObjectSchema, waitOptionsSchema } from '../common/domain.ts';
import {
  ConflictError,
  NotFoundError,
  UnavailableError,
  UnsupportedError,
} from '../common/errors.ts';
import type { Clock, LocalApi, WaitOptions } from '../common/ports.ts';
import {
  folderSchema,
  launchSchema,
  profileChangesSchema,
  profileDraftSchema,
  profileFilterSchema,
  profileProxySchema,
  profileSchema,
  networkPreparationSchema,
} from './domain.ts';
import type {
  DevTools,
  Folder,
  Launch,
  Profile,
  ProfileChanges,
  ProfileDraft,
  ProfileFilter,
  ProfileProxy,
  RunningBrowser,
} from './domain.ts';
import type { BrowserHost } from './ports.ts';

const path = (id: string, tail = ''): string => `/v1/profiles/${encodeURIComponent(id)}${tail}`;
function profile(d: Record<string, unknown>): Profile {
  return profileSchema.parse({ ...jsonObjectSchema.parse(d['profile']), etag: d['etag'] });
}
export class Profiles {
  constructor(
    private readonly api: LocalApi,
    private readonly browser: BrowserHost,
    private readonly clock: Clock,
  ) {}
  async list(filter: ProfileFilter = {}): Promise<Profile[]> {
    return z
      .array(profileSchema)
      .parse(
        (await this.api.call('GET', '/v1/profiles', { query: profileFilterSchema.parse(filter) }))[
          'profiles'
        ],
      );
  }
  async get(id: string): Promise<Profile> {
    return profile(await this.api.call('GET', path(id)));
  }
  async find(name: string): Promise<Profile> {
    const found = (await this.list({ q: name })).filter((p) => p.name === name);
    const first = found[0];
    if (!first || found.length !== 1)
      throw new NotFoundError(`${found.length} profiles are named ${JSON.stringify(name)}`);
    return first;
  }
  async create(draft: ProfileDraft = {}): Promise<Profile> {
    return profile(
      await this.api.call('POST', '/v1/profiles', {
        body: { local: true, ...profileDraftSchema.parse(draft) },
      }),
    );
  }
  async update(current: Profile | string, changes: ProfileChanges): Promise<Profile> {
    const id = typeof current === 'string' ? current : current.id;
    const etag = typeof current === 'string' ? undefined : current.etag;
    return profile(
      await this.api.call('PATCH', path(id), {
        body: profileChangesSchema.parse(changes),
        ...(etag ? { headers: { 'if-match': etag } } : {}),
      }),
    );
  }
  async delete(id: string): Promise<void> {
    await this.api.call('DELETE', path(id));
  }
  async restore(id: string): Promise<Profile> {
    return profile(await this.api.call('POST', path(id, '/restore')));
  }
  async clone(id: string, cookies = false): Promise<Profile> {
    return profile(await this.api.call('POST', path(id, '/clone'), { body: { cookies } }));
  }
  async batch(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/profiles/batch', { body });
  }
  async defaults(): Promise<Record<string, unknown>> {
    return this.api.call('GET', '/v1/profile-defaults');
  }
  async setDefaults(fields: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.api.call('PUT', '/v1/profile-defaults', { body: fields });
  }
  async stopById(id: string): Promise<Record<string, unknown>> {
    return this.api.call('POST', path(id, '/stop'), { timeoutMs: 600_000 });
  }
  /** Confirm only after the person approves a possible IP change, including shared provider URLs. */
  async prepareNetwork(
    id: string,
    options: z.input<typeof networkPreparationSchema> = {},
  ): Promise<Record<string, unknown>> {
    const body = networkPreparationSchema.parse(options);
    return this.api.call('POST', path(id, '/network/prepare'), { body, timeoutMs: 600_000 });
  }
  async networkStatus(id: string): Promise<Record<string, unknown>> {
    return this.api.call('GET', path(id, '/network'));
  }
  /** An already sent provider control request may finish; it must not be replayed automatically. */
  async cancelNetwork(id: string): Promise<Record<string, unknown>> {
    return this.api.call('POST', path(id, '/network/cancel'));
  }
  async launch(id: string): Promise<Launch> {
    try {
      const d = await this.api.call('POST', path(id, '/launch'), { timeoutMs: 600_000 });
      return launchSchema.parse({ ...d, ...jsonObjectSchema.parse(d['launched'] ?? {}) });
    } catch (cause) {
      if (
        !(cause instanceof ConflictError) ||
        !cause.message.startsWith('no browser core is installed for this machine')
      )
        throw cause;
      throw new ConflictError(
        `${cause.message}. ` +
          'Open Desktop → Browser cores and select Download for a core for this machine, or run `wily --local cores list` and `wily --local cores install <id>` with an ID from that list. Wait for installation to finish, then launch the profile again.',
        cause.status,
        { cause },
      );
    }
  }
  async proxy(id: string): Promise<ProfileProxy | null> {
    let d: Record<string, unknown>;
    try {
      d = await this.api.call('GET', path(id, '/proxy'));
    } catch (e) {
      if (e instanceof NotFoundError && e.message.startsWith('the app has no '))
        throw new UnsupportedError('update the app for GET /v1/profiles/{id}/proxy', 404);
      throw e;
    }
    if (d['proxy'] === null) return null;
    const p = jsonObjectSchema.parse(d['proxy']);
    return profileProxySchema.parse({
      ...p,
      proxy_id: p['id'],
      profile_id: d['profile_id'],
      running: d['running'],
    });
  }
  async folders(): Promise<Folder[]> {
    return z
      .array(folderSchema)
      .parse((await this.api.call('GET', '/v1/profile-folders'))['folders']);
  }
  async createFolder(name: string): Promise<Folder> {
    return folderSchema.parse(
      (
        await this.api.call('POST', '/v1/profile-folders', {
          body: { name: nameSchema.parse(name) },
        })
      )['folder'],
    );
  }
  async deleteFolder(id: string): Promise<void> {
    await this.api.call('DELETE', `/v1/profile-folders/${encodeURIComponent(id)}`);
  }
  async renameFolder(id: string, name: string): Promise<Folder> {
    return folderSchema.parse(
      (
        await this.api.call('PATCH', `/v1/profile-folders/${encodeURIComponent(id)}`, {
          body: { name: nameSchema.parse(name) },
        })
      )['folder'],
    );
  }
  async cookies(id: string, values = false): Promise<Record<string, unknown>> {
    return this.api.call('GET', path(id, '/cookies'), { query: { values } });
  }
  async importCookies(
    id: string,
    cookies: Record<string, unknown>[],
    replace = false,
  ): Promise<Record<string, unknown>> {
    return this.api.call('POST', path(id, '/cookies/import'), { body: { cookies, replace } });
  }
  async deleteCookies(
    id: string,
    cookies: { name: string; domain: string; path?: string }[],
  ): Promise<Record<string, unknown>> {
    return this.api.call('POST', path(id, '/cookies/delete'), { body: { cookies } });
  }
  async clearCookies(id: string): Promise<Record<string, unknown>> {
    return this.api.call('DELETE', path(id, '/cookies'));
  }
  async exportCookies(id: string): Promise<Record<string, unknown>> {
    return this.api.call('GET', path(id, '/cookies/export'));
  }
  async snapshots(id: string): Promise<Record<string, unknown>> {
    return this.api.call('GET', path(id, '/snapshots'));
  }
  async restoreSnapshot(id: string, snapshotId: string): Promise<Record<string, unknown>> {
    return this.api.call('POST', path(id, `/snapshots/${encodeURIComponent(snapshotId)}/restore`));
  }
  async stateAccess(id: string, page = 1, limit = 20): Promise<Record<string, unknown>> {
    return this.api.call('GET', path(id, '/state-access'), { query: { page, limit } });
  }
  async importText(text: string, dryRun = true): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/profiles/import', { body: { text, dry_run: dryRun } });
  }
  async bulk(
    action: 'move' | 'add_tags' | 'remove_tags' | 'set_proxy' | 'trash' | 'restore',
    ids: string[],
    fields: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/profiles/bulk', { body: { action, ids, ...fields } });
  }
  async devtools(launch: Launch, options: WaitOptions = {}): Promise<DevTools> {
    waitOptionsSchema.parse(options);
    const deadline = this.clock.now() + (options.timeoutMs ?? 30_000);
    for (;;) {
      options.signal?.throwIfAborted();
      const found = await this.browser.readDevTools(launch.user_data_dir);
      if (found) return found;
      const left = deadline - this.clock.now();
      if (left <= 0)
        throw new UnavailableError(`the browser of ${launch.profile_id} wrote no DevTools port`);
      await this.clock.sleep(Math.min(options.intervalMs ?? 200, left), options.signal);
    }
  }
  async attach(id: string): Promise<RunningBrowser> {
    // Refuse path traversal before deriving a directory from a public argument.
    z.uuid().parse(id);
    const directory = this.browser.userDataDir(id);
    const d = await this.browser.readDevTools(directory);
    if (!d || !(await this.browser.alive(d)))
      throw new ConflictError(`the browser of profile ${id} does not run on this machine`);
    const process = await this.browser.findProcess(directory);
    return Object.freeze({
      profile_id: id,
      pid: process?.pid ?? null,
      user_data_dir: directory,
      devtools: d,
      proxy_server: process?.proxyServer ?? null,
    });
  }
  async stop(launch: Launch | RunningBrowser, options: WaitOptions = {}): Promise<Profile> {
    waitOptionsSchema.parse(options);
    const deadline = this.clock.now() + (options.timeoutMs ?? 30_000);
    options.signal?.throwIfAborted();
    const d =
      'devtools' in launch
        ? launch.devtools
        : await this.browser.readDevTools(launch.user_data_dir);
    if (d && (await this.browser.alive(d)))
      await this.browser.close(d, Math.max(1, deadline - this.clock.now()));
    for (;;) {
      options.signal?.throwIfAborted();
      const p = profile(
        await this.api.call('GET', path(launch.profile_id), {
          timeoutMs: Math.max(1, deadline - this.clock.now()),
          ...(options.signal ? { signal: options.signal } : {}),
        }),
      );
      if (!p.running) return p;
      const left = deadline - this.clock.now();
      if (left <= 0)
        throw new UnavailableError(`${launch.profile_id} still runs after Browser.close`);
      await this.clock.sleep(Math.min(options.intervalMs ?? 500, left), options.signal);
    }
  }
  /** Launch → callback → stop, including when obtaining CDP or the callback fails. */
  async running<T>(
    id: string,
    work: (devtools: DevTools) => Promise<T>,
    options: WaitOptions = {},
  ): Promise<T> {
    waitOptionsSchema.parse(options);
    const launch = await this.launch(id);
    let result: T;
    try {
      result = await work(await this.devtools(launch, options));
    } catch (failure) {
      try {
        // Cancellation of the work must not cancel cleanup.
        await this.stop(launch, { timeoutMs: options.timeoutMs ?? 30_000 });
      } catch (cleanup) {
        // oxlint-disable-next-line preserve-caught-error -- both errors are retained; cause is the original work failure.
        throw new AggregateError([failure, cleanup], 'work and browser cleanup both failed', {
          cause: failure,
        });
      }
      throw failure;
    }
    await this.stop(launch, { timeoutMs: options.timeoutMs ?? 30_000 });
    return result;
  }
}
