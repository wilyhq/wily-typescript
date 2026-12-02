import { chromium } from 'playwright';
import { ProxyAgent, request } from 'undici';
import { Wily } from '@wilyhq/client';

await using wily = await Wily.connect();
const profile = await wily.profiles.find(process.argv[2] ?? 'shop-de-1');
const running = await wily.profiles.attach(profile.id);
console.log('pid', running.pid, 'CDP', running.devtools.httpUrl);
const proxy = await wily.profiles.proxy(profile.id);
// upstream contains a password and a server-filled {session}: never print it.
// Undici ProxyAgent handles HTTP(S) proxies, not SOCKS5. The local forwarder is HTTP.
const forwarder = proxy?.proxy_server ?? running.proxy_server;
if (forwarder?.startsWith('http')) {
  const agent = new ProxyAgent(forwarder);
  try {
    const response = await request('https://api.ipify.org', { dispatcher: agent });
    console.log('exit IP through the profile forwarder', await response.body.text());
  } finally {
    await agent.close();
  }
}
const browser = await chromium.connectOverCDP(running.devtools.httpUrl);
try {
  const context = browser.contexts()[0];
  if (!context) throw new Error('Wily browser has no context');
  const page = await context.newPage();
  await page.goto('https://wily.bot/');
  console.log(await page.title());
} finally {
  await browser.close();
}
// Leave somebody else's browser running unless stopping it was explicitly requested.
if (process.argv.includes('--stop')) await wily.profiles.stop(running);
