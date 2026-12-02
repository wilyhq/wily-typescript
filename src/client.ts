import { z } from 'zod';
import { App } from './app/application.ts';
import { doorSchema } from './common/domain.ts';
import type { Door } from './common/domain.ts';
import { dataDir, discover, socketDoor } from './common/infrastructure/discovery.ts';
import { HttpApi, systemClock } from './common/infrastructure/http.ts';
import { Profiles } from './profiles/application.ts';
import { LocalBrowser } from './profiles/infrastructure/browser.ts';
import { Proxies } from './proxies/application.ts';

const optionsSchema = z
  .strictObject({
    dataDir: z.string().min(1).optional(),
    socket: z.string().min(1).optional(),
    port: z.int().min(1).max(65535).optional(),
    token: z.string().min(1).optional(),
    timeoutMs: z.int().positive().max(2_147_483_647).optional(),
  })
  .refine((d) => !(d.socket && d.port), 'choose a socket or TCP, not both')
  .refine((d) => !d.port || !!d.token, 'TCP requires a token')
  .refine((d) => !d.token || !!d.port, 'token requires an explicit TCP port');
export type ConnectOptions = z.input<typeof optionsSchema>;

export class Wily implements AsyncDisposable {
  readonly app: App;
  readonly proxies: Proxies;
  readonly profiles: Profiles;
  private readonly api: HttpApi;
  /** Token is not enumerable on door, so inspecting the client does not print it. */
  private constructor(
    readonly door: Door,
    root: string,
    timeoutMs?: number,
  ) {
    this.api = new HttpApi(door, timeoutMs);
    this.app = new App(this.api, systemClock);
    this.proxies = new Proxies(this.api);
    this.profiles = new Profiles(this.api, new LocalBrowser(root), systemClock);
  }
  static async connect(options: ConnectOptions = {}): Promise<Wily> {
    const opts = optionsSchema.parse(options);
    const root = opts.dataDir ?? dataDir();
    const chosen = opts.socket
      ? socketDoor(opts.socket)
      : opts.port
        ? { kind: 'tcp' as const, address: `127.0.0.1:${opts.port}`, token: opts.token }
        : await discover(root);
    const door = doorSchema.parse(chosen);
    if (door.kind === 'tcp')
      Object.defineProperty(door, 'token', { value: door.token, enumerable: false });
    return new Wily(Object.freeze(door), root, opts.timeoutMs);
  }
  async close(): Promise<void> {
    await this.api.close();
  }
  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }
}
