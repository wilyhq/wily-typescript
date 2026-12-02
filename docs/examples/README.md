# Runnable examples

Node.js 24.11+ runs these TypeScript files directly. No ts-node/tsx required.

```sh
git clone https://github.com/wilyhq/wily-typescript.git
cd wily-typescript
npm ci
node docs/examples/quickstart.ts
node docs/examples/launch-playwright.ts "shop-de-1"
```

Start Wily (desktop app or `wily serve`) first. All but quickstart/sign-in need an account
signed in; launch also needs an installed core. Playwright is a development dependency here.
It drives Wily's browser, so no browser download is needed.

| Script                     | Demonstrates                                                     |
| -------------------------- | ---------------------------------------------------------------- |
| quickstart.ts              | discovery, health, signed-in user, useful errors                 |
| sign-in.ts                 | device-code login                                                |
| proxies.ts                 | Zod DTO, check before saving, CRUD, dry-run import               |
| profiles.ts                | folder/profile creation, ETag update, list, clone, trash/restore |
| launch-playwright.ts       | launch → CDP → stop, with explicit cleanup                       |
| launch-playwright-short.ts | callback-scoped browser lifetime                                 |
| attach-running.ts          | existing browser, proxy forwarder, Playwright, optional `--stop` |

**proxies.ts and profiles.ts change real account data.** Read them before running.
The proxy example uses a reserved example provider and must be configured.
Profiles example leaves created records for inspection. Attach leaves the existing browser
running by default: add `--stop` to stop it.
