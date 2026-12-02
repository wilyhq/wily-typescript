import type { Clock, LocalApi, WaitOptions } from '../common/ports.ts';
import { waitOptionsSchema } from '../common/domain.ts';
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
