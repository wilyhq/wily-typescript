import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { RemoteBrowsers } from '@wilyhq/client';

// A browser on the wily server: start, drive with Playwright over CDP, close.
// WILY_API_KEY=wily_sk_… (Settings → Workspace keys, scope `browsers`). No Wily app, no
// `playwright install`. `session` closes the browser after the callback, when it throws too:
// a browser is charged by the minute until it ends.
const url = process.argv[2] ?? 'https://example.com';
await mkdir('remote-quickstart', { recursive: true });
await using remote = new RemoteBrowsers();
await remote.session({ timeout_s: 120, metadata: { example: 'quickstart' } }, async (browser) => {
  console.log('browser', browser.id, 'is', browser.status);
  const cdp = await chromium.connectOverCDP(browser.connect_url);
  const page = cdp.contexts()[0]?.pages()[0]; // the browser opens with one tab
  if (!page) throw new Error('the remote browser has no tab');
  await page.goto(url);
  console.log('title:', await page.title());
  await page.screenshot({ path: 'remote-quickstart/page.png', fullPage: true });
  await page.pdf({ path: 'remote-quickstart/page.pdf' }); // the remote browser is headless
  console.log('saved remote-quickstart/page.png and page.pdf');
  await cdp.close(); // over CDP: only disconnects
});
console.log('closed; minutes this month:', (await remote.usage()).minutes.used);
