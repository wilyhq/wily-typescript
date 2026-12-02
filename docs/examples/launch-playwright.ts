import { chromium } from 'playwright';
import { Wily } from '@wilyhq/client';

// No `playwright install`: Wily owns the profile's browser.
await using wily = await Wily.connect();
const profile = await wily.profiles.find(process.argv[2] ?? 'shop-de-1');
const launch = await wily.profiles.launch(profile.id);
try {
  for (const warning of launch.warnings) console.warn(warning);
  const devtools = await wily.profiles.devtools(launch);
  const browser = await chromium.connectOverCDP(devtools.httpUrl);
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error('Wily browser has no context');
    const page = await context.newPage(); // Do not grab browser-UI targets from existing pages.
    await page.goto('https://wily.bot/');
    console.log(await page.title());
  } finally {
    await browser.close();
  } // Disconnect Playwright; does not stop Wily's browser.
} finally {
  await wily.profiles.stop(launch);
} // CDP Browser.close + app state confirmation.
