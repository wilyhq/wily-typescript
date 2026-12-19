import { chromium } from 'playwright';
import { ConflictError, RemoteBrowsers } from '@wilyhq/client';

// A long job on one browser: leave and come back within 60 s (after that it ends as `idle`),
// take it over with a new token (`reconnect` cuts off the old one), and give it more time.
await using remote = new RemoteBrowsers();
await remote.session({ timeout_s: 120 }, async (browser) => {
  const first = await chromium.connectOverCDP(browser.connect_url);
  await first.contexts()[0]?.pages()[0]?.goto('https://example.com/');
  await first.close(); // over CDP this only disconnects
  console.log('disconnected; the browser is still', (await remote.get(browser.id)).status);

  const again = await chromium.connectOverCDP(browser.connect_url);
  console.log('back on the same tab:', again.contexts()[0]?.pages()[0]?.url());
  await again.close();

  const connection = await remote.reconnect(browser.id);
  console.log('new token issued; the old connect_url is dead now');
  const taken = await chromium.connectOverCDP(connection.connect_url);
  console.log('taken over:', await taken.contexts()[0]?.pages()[0]?.title());

  const longer = await remote.extend(browser.id, 300);
  console.log('expires at', longer.expires_at, `(${longer.timeout_s} s in all)`);
  try {
    await remote.extend(browser.id, 24 * 3600);
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
    console.log('a day more is past the ceiling:', error.reason, error.details);
  }
  await taken.close();
});
