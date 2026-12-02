import type { DevTools } from './domain.ts';

export interface BrowserHost {
  userDataDir(profileId: string): string;
  readDevTools(directory: string): Promise<DevTools | null>;
  alive(devtools: DevTools): Promise<boolean>;
  close(devtools: DevTools, timeoutMs: number): Promise<void>;
  findProcess(directory: string): Promise<{ pid: number; proxyServer: string | null } | null>;
}
