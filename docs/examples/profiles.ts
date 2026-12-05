import { ConflictError, Wily } from '@wilyhq/client';

// MUTATES your workspace: creates a folder and profiles; leaves them for inspection.
await using wily = await Wily.connect();
console.log('plan', (await wily.app.workspace())['subscription']);
console.log('profile defaults', await wily.profiles.defaults());
const proxy = await wily.proxies.find('de-residential-1');
const createdFolder = await wily.profiles.createFolder('Shops');
const folder = await wily.profiles.renameFolder(createdFolder.id, 'Shops demo');
const profile = await wily.profiles.create({
  name: 'shop-de-1',
  local: true, // New synthetic profile: no cloud snapshots to delete.
  folder_id: folder.id,
  os: 'windows11',
  proxy_id: proxy.id,
  webrtc: 'proxy',
  tags: ['shop', 'de'],
  start_url: 'https://wily.bot/',
  launch_args: ['--start-maximized'],
});
const current = await wily.profiles.get(profile.id);
try {
  const updated = await wily.profiles.update(current, {
    notes: 'warmed up',
    languages: ['de-DE', 'en-US'],
  });
  console.log('site languages', updated.languages);
} catch (e) {
  if (!(e instanceof ConflictError)) throw e;
  console.log('changed elsewhere: read again, merge, retry');
}
for (const p of await wily.profiles.list({ tag: 'shop' }))
  console.log(p.name, p.state, p.proxy?.name);
const copy = await wily.profiles.clone(profile.id);
console.log('cookies', (await wily.profiles.cookies(copy.id))['cookies']);
console.log('snapshots', (await wily.profiles.snapshots(copy.id))['snapshots']);
// Clear/delete cookies, restore a snapshot and bulk('trash', ...) only with explicit intent.
await wily.profiles.delete(copy.id);
await wily.profiles.restore(copy.id);
console.log('CSV preview', await wily.profiles.importText('name\nsynthetic'));
