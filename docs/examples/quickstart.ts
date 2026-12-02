import { AuthRequiredError, UnavailableError, Wily } from '@wilyhq/client';

try {
  await using wily = await Wily.connect();
  const health = await wily.app.health();
  console.log(`${health.app} ${health.version} (pid ${health.pid}) via ${wily.door.kind}`);
  try {
    console.log('signed in as', (await wily.app.whoami()).email);
  } catch (e) {
    if (!(e instanceof AuthRequiredError)) throw e;
    console.log('not signed in: run `wily login` or docs/examples/sign-in.ts');
  }
} catch (e) {
  if (!(e instanceof UnavailableError)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
