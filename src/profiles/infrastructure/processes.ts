import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import psList from 'ps-list';
import { z } from 'zod';

const exec = promisify(execFile);
const windowsProcessSchema = z.object({
  ProcessId: z.int(),
  ParentProcessId: z.int(),
  CommandLine: z.string().nullable(),
});
export function parseWindowsProcesses(text: string): { pid: number; ppid: number; cmd: string }[] {
  const raw: unknown = JSON.parse(text);
  return z
    .array(windowsProcessSchema)
    .parse(Array.isArray(raw) ? raw : [raw])
    .map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, cmd: p.CommandLine ?? '' }));
}
export async function listProcesses(): Promise<{ pid: number; ppid: number; cmd?: string }[]> {
  if (process.platform !== 'win32') return psList();
  // ps-list on Windows returns names only, not command lines. CIM is available in Windows PowerShell 5.1.
  const { stdout } = await exec(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference='Stop'; @(Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine) | ConvertTo-Json -Compress",
    ],
    { windowsHide: true, timeout: 5000, maxBuffer: 16 * 1024 * 1024 },
  );
  return parseWindowsProcesses(stdout.replace(/^\uFEFF/, ''));
}
