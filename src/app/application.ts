import { z } from 'zod';
import type { Clock, LocalApi, WaitOptions } from '../common/ports.ts';
import { jsonObjectSchema, waitOptionsSchema } from '../common/domain.ts';
import { DeniedError, NotFoundError, UnsupportedError } from '../common/errors.ts';
import { authStatusSchema, deviceCodeSchema, healthSchema, userSchema } from './domain.ts';
import type { AuthStatus, DeviceCode, Health, User } from './domain.ts';

export class App {
  constructor(
    private readonly api: LocalApi,
    private readonly clock: Clock,
  ) {}
  async health(): Promise<Health> {
    return healthSchema.parse(await this.api.call('GET', '/v1/health'));
  }
  async authStatus(): Promise<AuthStatus> {
    return authStatusSchema.parse(await this.api.call('GET', '/v1/auth/status'));
  }
  async whoami(): Promise<User> {
    const d = await this.api.call('GET', '/v1/auth/whoami');
    return userSchema.parse(d['user'] ?? d);
  }
  async loginDevice(): Promise<DeviceCode> {
    return deviceCodeSchema.parse(await this.api.call('POST', '/v1/auth/device'));
  }
  async logout(): Promise<void> {
    await this.api.call('POST', '/v1/auth/logout');
  }
  async openapi(): Promise<Record<string, unknown>> {
    try {
      return await this.api.call('GET', '/openapi.json');
    } catch (e) {
      if (e instanceof NotFoundError)
        throw new UnsupportedError('this app has no /openapi.json: update it past 0.1.6', 404);
      throw e;
    }
  }
  async workspace(): Promise<Record<string, unknown>> {
    return jsonObjectSchema.parse((await this.api.call('GET', '/v1/workspace'))['workspace']);
  }
  async coreChangelog(id: string): Promise<string[]> {
    return z
      .array(z.string())
      .parse(
        (await this.api.call('GET', `/v1/cores/${encodeURIComponent(id)}/changelog`))['entries'],
      );
  }
  async cores(): Promise<Record<string, unknown>> {
    return this.api.call('GET', '/v1/cores');
  }
  async coreChannel(name: string, enabled: boolean): Promise<Record<string, unknown>> {
    return this.api.call('PUT', `/v1/cores/channels/${encodeURIComponent(name)}`, {
      body: { enabled },
    });
  }
  async installCore(id: string): Promise<Record<string, unknown>> {
    return this.api.call('POST', `/v1/cores/${encodeURIComponent(id)}/install`, {
      timeoutMs: 600_000,
    });
  }
  async removeCore(id: string): Promise<Record<string, unknown>> {
    return this.api.call('DELETE', `/v1/cores/${encodeURIComponent(id)}`);
  }
  async settings(): Promise<Record<string, unknown>> {
    return this.api.call('GET', '/v1/settings');
  }
  async setSetting(key: string, value: string | null): Promise<Record<string, unknown>> {
    const path = `/v1/settings/${encodeURIComponent(key)}`;
    return value === null
      ? this.api.call('DELETE', path)
      : this.api.call('PUT', path, { body: { value } });
  }
  async syncSettings(): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/settings/sync');
  }
  async devices(): Promise<Record<string, unknown>> {
    return this.api.call('GET', '/v1/devices');
  }
  async renameDevice(id: string, name: string): Promise<Record<string, unknown>> {
    return this.api.call('PATCH', `/v1/devices/${encodeURIComponent(id)}`, { body: { name } });
  }
  async revokeDevice(id: string): Promise<Record<string, unknown>> {
    return this.api.call('DELETE', `/v1/devices/${encodeURIComponent(id)}`);
  }
  async refreshCores(): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/cores/refresh');
  }
  async coreStatus(id: string): Promise<Record<string, unknown>> {
    return this.api.call('GET', `/v1/cores/${encodeURIComponent(id)}`);
  }
  async launchCore(
    id: string,
    options: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    return this.api.call('POST', `/v1/cores/${encodeURIComponent(id)}/launch`, { body: options });
  }
  async checkUpdate(channel?: 'stable' | 'beta'): Promise<Record<string, unknown>> {
    return this.api.call('GET', '/v1/update/check', { query: channel ? { channel } : {} });
  }
  async applyUpdate(channel?: 'stable' | 'beta'): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/update/apply', {
      body: channel ? { channel } : {},
      timeoutMs: 600_000,
    });
  }
  async waitSignedIn(options: WaitOptions = {}): Promise<AuthStatus> {
    waitOptionsSchema.parse(options);
    const deadline = this.clock.now() + (options.timeoutMs ?? 600_000);
    for (;;) {
      options.signal?.throwIfAborted();
      if (this.clock.now() >= deadline)
        throw new DeniedError('device sign-in was not confirmed in time');
      const status = authStatusSchema.parse(
        await this.api.call('GET', '/v1/auth/status', {
          timeoutMs: Math.max(1, deadline - this.clock.now()),
          ...(options.signal ? { signal: options.signal } : {}),
        }),
      );
      if (status.signed_in) return status;
      const state = status.device_login?.['state'];
      if (typeof state === 'string' && ['denied', 'expired', 'failed'].includes(state))
        throw new DeniedError(`device sign-in ended: ${state}`);
      const left = deadline - this.clock.now();
      if (left <= 0) throw new DeniedError('device sign-in was not confirmed in time');
      await this.clock.sleep(Math.min(options.intervalMs ?? 2000, left), options.signal);
    }
  }
}
