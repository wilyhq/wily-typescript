import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { listProcesses } from './processes.ts';
import { z } from 'zod';
import { devToolsSchema } from '../domain.ts';
import type { DevTools } from '../domain.ts';
import type { BrowserHost } from '../ports.ts';
import { UnavailableError, WilyError } from '../../common/errors.ts';

const versionSchema = z.object({ webSocketDebuggerUrl: z.string() });
export class LocalBrowser implements BrowserHost {
  constructor(private readonly root: string) {}
  userDataDir(id: string): string {
    return join(this.root, 'profiles', id);
  }
  async readDevTools(directory: string): Promise<DevTools | null> {
    try {
      const [port, browser_path] = (
        await readFile(join(directory, 'DevToolsActivePort'), 'utf8')
      ).split(/\r?\n/);
      if (!port || !/^\d+$/.test(port.trim())) return null;
      const parsed = devToolsSchema.safeParse({
        port: Number(port),
        browser_path: browser_path?.trim(),
      });
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
  async alive(d: DevTools): Promise<boolean> {
    try {
      const answer = await fetch(`${d.httpUrl}/json/version`, {
        signal: AbortSignal.timeout(2000),
        redirect: 'error',
      });
      return answer.ok && versionSchema.parse(await answer.json()).webSocketDebuggerUrl === d.wsUrl;
    } catch {
      return false;
    }
  }
  async close(d: DevTools, timeoutMs: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(d.wsUrl);
      const finish = (error?: Error): void => {
        clearTimeout(timer);
        ws.close();
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(
        () => finish(new UnavailableError('Browser.close timed out')),
        timeoutMs,
      );
      ws.addEventListener(
        'open',
        () => ws.send(JSON.stringify({ id: 1, method: 'Browser.close' })),
        { once: true },
      );
      ws.addEventListener(
        'error',
        () => finish(new UnavailableError('cannot connect to browser CDP')),
        { once: true },
      );
      ws.addEventListener('close', () => finish(), { once: true });
      ws.addEventListener('message', (event) => {
        let response: unknown;
        try {
          response = JSON.parse(String(event.data));
        } catch {
          return;
        }
        const parsed = z
          .object({ id: z.literal(1), error: z.unknown().optional() })
          .safeParse(response);
        if (parsed.success)
          finish(parsed.data.error ? new WilyError('CDP refused Browser.close') : undefined);
      });
    });
  }
  async findProcess(
    directory: string,
  ): Promise<{ pid: number; proxyServer: string | null } | null> {
    // Process visibility differs by OS/permissions; CDP remains authoritative.
    const processes = await listProcesses().catch(() => []);
    const matches = processes.filter(
      (p) =>
        p.cmd &&
        !readSwitch(p.cmd, 'type') &&
        samePath(readSwitch(p.cmd, 'user-data-dir'), directory),
    );
    const top = matches.find((p) => !matches.some((parent) => parent.pid === p.ppid));
    return top ? { pid: top.pid, proxyServer: readSwitch(top.cmd ?? '', 'proxy-server') } : null;
  }
}
export function readSwitch(command: string, name: string): string | null {
  // Handles --name=value, --name="value with spaces", and "--name=value with spaces".
  // Unix ps flattens argv without quoting paths that contain spaces.
  const match = new RegExp(
    `(?:^|\\s)(?:"--${name}=([^"]*)"|--${name}="([^"]*)"|--${name}=([^"]+?))(?=\\s--|\\s"|$)`,
  ).exec(command);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}
function samePath(found: string | null, wanted: string): boolean {
  if (!found) return false;
  return normalize(found) === normalize(wanted);
}
function normalize(value: string): string {
  const path = value.replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? path.toLowerCase() : path;
}
