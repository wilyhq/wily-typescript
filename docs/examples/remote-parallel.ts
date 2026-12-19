import { setTimeout } from 'node:timers/promises';
import { chromium } from 'playwright';
import { LimitError, RemoteBrowsers, UnavailableError } from '@wilyhq/client';
import type { RemoteBrowser } from '@wilyhq/client';

// Many pages, few browsers: as many workers as the workspace has free places (2 by default),
// each keeping one browser for many pages. LimitError (someone took the place) and
// UnavailableError (the server is full) are waited out.
const urls = process.argv.slice(2);
if (!urls.length)
  urls.push(
    'https://example.com',
    'https://example.org',
    'https://www.iana.org/help/example-domains',
  );
await using remote = new RemoteBrowsers();

async function start(): Promise<RemoteBrowser> {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await remote.create({ timeout_s: 300, metadata: { example: 'parallel' } });
    } catch (error) {
      if (!(error instanceof LimitError || error instanceof UnavailableError)) throw error;
      console.log(`no place yet (${error.reason}): retrying in 15 s`);
      await setTimeout(15_000);
    }
  }
  throw new Error('no browser after all attempts');
}
const results: [string, string][] = [];
async function worker(): Promise<void> {
  const browser = await start();
  try {
    const cdp = await chromium.connectOverCDP(browser.connect_url);
    const page = cdp.contexts()[0]?.pages()[0];
    if (!page) throw new Error('no tab');
    for (let url = urls.shift(); url; url = urls.shift()) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      results.push([url, await page.title()]);
    }
    await cdp.close();
  } finally {
    await remote.close(browser.id);
  }
}
const { concurrent } = await remote.usage();
const width = Math.max(1, Math.min(concurrent.limit - concurrent.used, urls.length));
console.log(`${urls.length} pages over ${width} browsers`);
await Promise.all(Array.from({ length: width }, worker));
for (const [url, title] of results) console.log(`${url}  →  ${title}`);
