import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { RemoteBrowsers } from '@wilyhq/client';

// A download the remote browser starts by itself stays on the server and is deleted with it.
// Take files the way the page would: page.request sends the browser's cookies and returns the
// bytes here.
const PAGE = 'https://www.rfc-editor.org/rfc/rfc9110.html';
const FILE = 'rfc9110.txt';
await mkdir('remote-download', { recursive: true });
await using remote = new RemoteBrowsers();
await remote.session({ timeout_s: 120 }, async (browser) => {
  const cdp = await chromium.connectOverCDP(browser.connect_url);
  const page = cdp.contexts()[0]?.pages()[0];
  if (!page) throw new Error('no tab');
  await page.goto(PAGE); // on a real site: sign in, open the report, find its link
  const response = await page.request.get(new URL(FILE, page.url()).href);
  if (!response.ok()) throw new Error(`${response.status()} for ${FILE}`);
  const body = await response.body();
  await writeFile(`remote-download/${FILE}`, body);
  console.log(
    `${response.status()} ${response.headers()['content-type']}: remote-download/${FILE} (${body.length} bytes)`,
  );
  await cdp.close();
});
