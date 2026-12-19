import { RemoteBrowsers } from '@wilyhq/client';

// The workspace's remote browsers (a colleague's too): live ones, their tabs, where they went,
// usage. `--close-all` closes every live browser — a cleanup after a crashed script.
await using remote = new RemoteBrowsers();
const usage = await remote.usage();
console.log(
  `live ${usage.concurrent.used}/${usage.concurrent.limit}, minutes ${usage.minutes.used}/${usage.minutes.limit}`,
);
for await (const browser of remote.list('live')) {
  console.log(
    `\n${browser.id}  ${browser.status}  since ${browser.started_at}  until ${browser.expires_at}`,
  );
  console.log('  metadata', browser.metadata);
  if (browser.running)
    for (const page of await remote.pages(browser.id))
      console.log(`  tab  ${page.url}  ${page.title}`);
  let shown = 0;
  for await (const nav of remote.navigations(browser.id)) {
    console.log(`  ${nav.at}  ${nav.blocked ? 'BLOCKED ' : ''}${nav.url}`);
    if (++shown === 10) break;
  }
}
console.log('\nlast ended:');
let ended = 0;
for await (const browser of remote.list()) {
  if (!browser.ended) continue;
  console.log(`  ${browser.id}  ${browser.end_reason}  ${Math.round(browser.browser_ms / 1000)} s`);
  if (++ended === 5) break;
}
if (process.argv.includes('--close-all'))
  console.log('\nclosed:', (await remote.closeAll()).join(', ') || 'nothing was live');
