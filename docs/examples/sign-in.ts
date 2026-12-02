import { Wily } from '@wilyhq/client';

await using wily = await Wily.connect();
if (!(await wily.app.authStatus()).signed_in) {
  const code = await wily.app.loginDevice();
  console.log(
    'Open',
    code.verification_uri_complete || code.verification_uri,
    'and confirm',
    code.user_code,
  );
  await wily.app.waitSignedIn({
    timeoutMs: code.expires_in * 1000,
    intervalMs: code.interval * 1000,
  });
}
console.log('signed in as', (await wily.app.whoami()).email);
