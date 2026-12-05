import { ConflictError, Wily } from '@wilyhq/client';

// MUTATES your workspace: creates a folder and profiles; leaves them for inspection.
await using wily = await Wily.connect();
const proxy = await wily.proxies.find('de-residential-1');
const folder = await wily.profiles.createFolder('Shops');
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
  await wily.profiles.update(current, { notes: 'warmed up' });
} catch (e) {
  if (!(e instanceof ConflictError)) throw e;
  console.log('changed elsewhere: read again, merge, retry');
}
for (const p of await wily.profiles.list({ tag: 'shop' }))
  console.log(p.name, p.state, p.proxy?.name);
const copy = await wily.profiles.clone(profile.id);
await wily.profiles.delete(copy.id);
await wily.profiles.restore(copy.id);
