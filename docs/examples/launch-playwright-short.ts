import { chromium } from 'playwright';
import { Wily } from '@wilyhq/client';

await using wily = await Wily.connect();
const profile = await wily.profiles.find(process.argv[2] ?? 'shop-de-1');
await wily.profiles.running(profile.id, async (devtools) => {
  const browser = await chromium.connectOverCDP(devtools.httpUrl);
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error('Wily browser has no context');
    const page = await context.newPage();
    await page.goto('https://wily.bot/');
    console.log(await page.title());
  } finally {
    await browser.close();
  }
}); // Always stops the Wily profile, even if the callback throws.
