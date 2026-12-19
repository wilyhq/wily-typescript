import { chromium } from 'playwright';
import { z } from 'zod';
import { RemoteBrowsers } from '@wilyhq/client';

// A remote browser that wears a cloud profile: its fingerprint, and the cookies it left last time.
// The first browser runs with persist_profile, so its cookies become the profile's newest state
// at a regular end; the second starts from them. The profile must be cloud (not local) and
// without a proxy for now; while worn it is held (`ConflictError`, reason `profile_in_use`).
const profileId = process.argv[2];
if (!profileId) throw new Error('usage: remote-profile.ts <profile-id>');
const COOKIES = 'https://httpbin.org/cookies';
const stamp = String(Math.floor(Date.now() / 1000));
await using remote = new RemoteBrowsers();

const browser = await remote.create({
  profile_id: profileId,
  persist_profile: true,
  timeout_s: 120,
});
try {
  const cdp = await chromium.connectOverCDP(browser.connect_url);
  const page = cdp.contexts()[0]?.pages()[0];
  console.log('wearing the profile:', await page?.evaluate(() => navigator.userAgent));
  await page?.goto(`${COOKIES}/set?wily_sdk_example=${stamp}`); // stands in for a sign-in
  await cdp.close();
} finally {
  await remote.close(browser.id, { wait: true }); // cookies are written at the end: wait for it
}

await remote.session({ profile_id: profileId, timeout_s: 60 }, async (again) => {
  const cdp = await chromium.connectOverCDP(again.connect_url);
  const page = cdp.contexts()[0]?.pages()[0];
  await page?.goto(COOKIES);
  const kept = z
    .object({ cookies: z.record(z.string(), z.string()) })
    .parse(JSON.parse((await page?.innerText('body')) ?? '{}'));
  console.log('cookies the second browser sent:', kept.cookies);
  console.log('signed in again:', kept.cookies['wily_sdk_example'] === stamp);
  await cdp.close();
});
