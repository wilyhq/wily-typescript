import { startupHint } from './startup.ts';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { discoverySchema } from '../domain.ts';
import type { Door } from '../domain.ts';
import { UnavailableError } from '../errors.ts';

export function dataDir(
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  if (env['WILY_DATA_DIR']) return env['WILY_DATA_DIR'];
  if (platform === 'darwin') return posix.join(home, 'Library/Application Support/bot.wily.wily');
  if (platform === 'win32')
    return win32.join(env['APPDATA'] || win32.join(home, 'AppData/Roaming'), 'wily/wily/data');
  const xdg = env['XDG_DATA_HOME'];
  return posix.join(xdg && posix.isAbsolute(xdg) ? xdg : posix.join(home, '.local/share'), 'wily');
}

export function socketDoor(address: string): Door {
  return {
    kind: /^(\\\\\.\\pipe\\|\/\/\.\/pipe\/)/.test(address) ? 'named_pipe' : 'unix_socket',
    address,
  };
}

export async function discover(root: string): Promise<Door> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(join(root, 'desktop.json'), 'utf8'));
  } catch (cause) {
    if (typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'ENOENT')
      throw new UnavailableError(
        `the Wily app is not running (no desktop.json in ${root}). ${startupHint()}`,
      );
    throw new UnavailableError(`cannot read a valid desktop.json in ${root}`);
  }
  const result = discoverySchema.safeParse(raw);
  if (!result.success) throw new UnavailableError('invalid desktop.json');
  const d = result.data;
  if (d.socket) return socketDoor(d.socket);
  if (d.port && d.token) return { kind: 'tcp', address: `127.0.0.1:${d.port}`, token: d.token };
  throw new UnavailableError(`${d.app} (pid ${d.pid}) lists no usable door`);
}
