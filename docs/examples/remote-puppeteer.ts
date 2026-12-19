import { connect } from 'puppeteer-core';
import { RemoteBrowsers } from '@wilyhq/client';

// The same with Puppeteer. `defaultViewport: null` keeps the browser's own window size;
// `disconnect()` leaves the browser running — it ends with `remote.close(id)` (here: `session`).
await using remote = new RemoteBrowsers();
await remote.session({ timeout_s: 120 }, async (browser) => {
  const cdp = await connect({
    browserWSEndpoint: browser.connect_url,
    defaultViewport: null,
  });
  const [page] = await cdp.pages();
  if (!page) throw new Error('the remote browser has no tab');
  await page.goto('https://example.com');
  console.log('title:', await page.title());
  console.log('user agent:', await cdp.userAgent());
  await cdp.disconnect();
});
