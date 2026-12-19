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

## Remote browsers

These need no app: a workspace key with the `browsers` scope in `WILY_API_KEY`. Every browser
is charged by the minute until closed; each script closes its own. Puppeteer is a development
dependency here, like Playwright. The agent example lives in `agent/` with its own
`package.json`, so Stagehand's dependency tree stays out of the SDK's. More in [remote browsers](../remote-browsers.md).

```sh
export WILY_API_KEY=wily_sk_…
node docs/examples/remote-quickstart.ts https://example.com
```

| Script                | Demonstrates                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------- |
| remote-quickstart.ts  | start, Playwright over CDP, screenshot and PDF, close                                         |
| remote-puppeteer.ts   | the same with Puppeteer (`disconnect`, `defaultViewport: null`)                               |
| remote-reconnect.ts   | disconnect and return to the same tabs, take over with a new token, extend                    |
| remote-parallel.ts    | many pages over as many browsers as the workspace allows, waiting out limits                  |
| remote-profile.ts     | wear a cloud profile: fingerprint and cookies kept between browsers (argument: profile id)    |
| remote-live-view.ts   | `live_url` in an iframe: a person acts, the script carries on                                 |
| remote-download.ts    | a file fetched through the page, with its cookies                                             |
| remote-inspect.ts     | live browsers, tabs, navigations, usage; `--close-all` cleans up                              |
| agent/remote-agent.ts | an AI agent (Stagehand v3 + Claude); own `npm install` in `agent/`, needs `ANTHROPIC_API_KEY` |

`remote-profile.ts` changes the cookies of the profile you give it.
