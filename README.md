# Wily for TypeScript

[![CI](https://github.com/wilyhq/wily-typescript/actions/workflows/ci.yml/badge.svg)](https://github.com/wilyhq/wily-typescript/actions/workflows/ci.yml)

Drive the [Wily](https://wily.bot/) desktop app from TypeScript or JavaScript:
proxies, profiles, launching browsers, and connecting Playwright/Puppeteer over CDP.
The TypeScript counterpart of [wily-python](https://github.com/wilyhq/wily-python).

**Node.js 24.11+ · ESM · macOS / Windows / Linux.** `Wily` talks to the running app, which owns
sign-in, credentials and browser state. `RemoteBrowsers` is the one part that talks to the wily
server directly: browsers there, reached with a workspace key — see
[remote browsers](docs/remote-browsers.md).

## Install

Not published to npm yet. Install from GitHub (the `prepare` script builds the package):

```sh
npm install git+https://github.com/wilyhq/wily-typescript.git
```

Start the Wily desktop app or `wily serve`, then sign in with `wily login`.
See [Wily installation](https://wily.bot/docs/install/) for app availability on your OS.

```ts
import { Wily } from '@wilyhq/client';

await using wily = await Wily.connect();
console.log(await wily.app.health());
for (const proxy of await wily.proxies.list()) {
  console.log(proxy.name, proxy.country, proxy.alive); // Not credentials.
}
```

Without explicit resource management, use `try/finally { await wily.close(); }`.

## Browser automation

```ts
import { chromium } from 'playwright';
import { Wily } from '@wilyhq/client';

await using wily = await Wily.connect();
const profile = await wily.profiles.find('shop-de-1');
await wily.profiles.running(profile.id, async (devtools) => {
  const browser = await chromium.connectOverCDP(devtools.httpUrl);
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error('No browser context');
    const page = await context.newPage();
    await page.goto('https://wily.bot/');
    console.log(await page.title());
  } finally {
    await browser.close(); // Disconnect Playwright.
  }
}); // Stop the profile with CDP Browser.close and wait for the app to save it.
```

`npm install playwright` is needed for this snippet; **no `playwright install`**:
Wily launches its own browser core. Puppeteer can use `devtools.wsUrl`.

## Remote browsers

```ts
import { RemoteBrowsers } from '@wilyhq/client';

await using remote = new RemoteBrowsers(); // WILY_API_KEY=wily_sk_… (scope `browsers`)
await remote.session({}, async (browser) => {
  console.log(browser.connect_url); // chromium.connectOverCDP(...) or puppeteer.connect(...)
});
```

No app and no local browser. Each browser is charged by the minute until closed.

## Guides

- **[For AI agents](docs/agents.md):** read-only preflight, task-to-method map, permissions,
  secrets, browser ownership and recovery. Start with `node docs/examples/quickstart.ts`;
  mutation examples are not connectivity checks.
- **Changing this repository:** read [AGENTS.md](AGENTS.md) first, then
  [development](docs/development.md). Run `npm ci` and `npm run check`; change code, tests,
  guide and example together, and require green CI before declaring the change ready.
- The SDK connects to an already running local app. Do not create/delete records, sign out,
  or stop somebody else's browser merely to test the connection.

- [Connecting and sign-in](docs/connecting.md)
- [Proxies and DTO validation](docs/proxies.md)
- [Profiles, ETags, launch/attach/stop](docs/profiles.md)
- [Remote browsers on the wily server](docs/remote-browsers.md)
- [Runnable examples](docs/examples/README.md)
- [Errors](docs/errors.md)
- [Development and quality gates](docs/development.md)
- [Tooling decisions and sources](docs/tooling.md)
- [Architecture](docs/architecture.md)
- [Python parity](docs/parity.md)

## Develop

```sh
npm ci
npm run check
node docs/examples/quickstart.ts
```

Undici 8 for pooled HTTP over sockets/pipes/TCP, Zod 4 for runtime DTO validation,
TypeScript 7 native checking, tsdown builds, Oxlint type-aware linting, Oxfmt formatting,
Vitest with coverage, dependency-cruiser architecture checks and Knip unused-code analysis.

MIT.
