import { expect, it } from 'vitest';
import { RemoteBrowsers } from '../src/index.ts';

// One browser on the real wily server through its whole life. It spends a browser-minute, so it
// runs only with WILY_REAL_SERVER=1 and a key with the `browsers` scope in WILY_API_KEY.
const enabled = Boolean(process.env['WILY_REAL_SERVER'] && process.env['WILY_API_KEY']);

it.skipIf(!enabled)('one remote browser through its life', { timeout: 120_000 }, async () => {
  await using remote = new RemoteBrowsers();
  const browser = await remote.create({ timeout_s: 60, metadata: { test: 'wily-typescript' } });
  try {
    expect(browser.connect_url.startsWith('wss://')).toBe(true);
    const live = [];
    for await (const b of remote.list('live')) live.push(b.id);
    expect(live).toContain(browser.id);
    expect((await remote.reconnect(browser.id)).connect_url).not.toBe(browser.connect_url);
    expect((await remote.extend(browser.id, 60)).timeout_s).toBeGreaterThanOrEqual(60);
    expect(Array.isArray(await remote.pages(browser.id))).toBe(true);
  } finally {
    const ended = await remote.close(browser.id, { wait: true });
    expect(ended?.end_reason).toBe('released');
  }
});
