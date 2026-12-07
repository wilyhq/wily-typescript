import { diagnosticReportSchema, proxyDraftSchema, Wily } from '@wilyhq/client';

// MUTATES your workspace. Replace example provider/credentials before running.
await using wily = await Wily.connect();
const draft = proxyDraftSchema.parse({
  name: 'de-residential-1',
  protocol: 'socks5',
  host: 'gate.example.net',
  port: 1080,
  username: 'customer-{session}',
  password: process.env['EXAMPLE_PROXY_PASSWORD'] ?? 'replace-me',
  kind: 'residential',
  country: 'de',
});
const check = await wily.proxies.checkDraft(draft);
console.log('exit', check.exit_ip, check.exit_country, check.latency_ms, 'ms');
const local = await wily.proxies.checkDraftLocal(draft);
if (local['report'] !== null && local['report'] !== undefined) {
  const diagnostic = diagnosticReportSchema.parse(local['report']);
  console.log('local check', diagnostic.summary);
  if (diagnostic.timing !== null && diagnostic.timing !== undefined) {
    console.log('local total', diagnostic.timing.total_duration_us, 'us');
    for (const attempt of diagnostic.timing.attempts)
      for (const phase of attempt.phases)
        console.log(attempt.attempt_id, phase.phase, phase.duration_us, phase.state);
  }
}
const proxy = await wily.proxies.create(draft);
try {
  console.log('local journal', (await wily.proxies.checkLocal(proxy.id))['report']);
  await wily.proxies.update(proxy.id, { notes: 'checked from TypeScript' });
  console.log(proxy.name, proxy.url({ withCredentials: false }));
  for (const p of await wily.proxies.list()) console.log(p.name, p.country, p.alive);
} finally {
  await wily.proxies.delete(proxy.id);
}
// Parsing only: dry-run by default, nothing is saved.
const report = await wily.proxies.importText('socks5://u:p@1.2.3.4:1080\nhttp://5.6.7.8:3128');
console.log('parsed', report['parsed']);
