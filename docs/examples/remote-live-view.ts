import { writeFile, unlink } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { chromium } from 'playwright';
import { RemoteBrowsers } from '@wilyhq/client';

// live_url: the browser's screen, taking clicks and keys, for a person or an <iframe>. Watching
// does not take the CDP client's place: the script keeps driving while a person acts. The URL
// carries the browser's token — treat the page that embeds it as private.
const escape = (s: string): string => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
await using remote = new RemoteBrowsers();
await remote.session({ timeout_s: 600 }, async (browser) => {
  const cdp = await chromium.connectOverCDP(browser.connect_url);
  const page = cdp.contexts()[0]?.pages()[0];
  if (!page) throw new Error('no tab');
  await page.goto('https://www.wikipedia.org/');

  const embed = 'remote-live-view.html';
  await writeFile(
    embed,
    `<!doctype html><meta charset="utf-8"><title>wily remote browser</title>
<style>body{margin:0;font:14px system-ui}p{margin:8px}iframe{width:100vw;height:calc(100vh - 40px);border:0}</style>
<p>The remote browser, live. Click and type in it; then press Enter in the terminal.</p>
<iframe src="${escape(browser.live_url ?? '')}"></iframe>`,
    { mode: 0o600 },
  );
  console.log(`open ${embed} in a browser`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question('Search for something in the live view, then press Enter here… ');
  rl.close();
  console.log('the person left the page at', page.url(), '—', await page.title());
  await unlink(embed);
  await cdp.close();
});
