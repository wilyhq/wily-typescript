# Remote browsers

`RemoteBrowsers` starts browsers on the wily server and hands their CDP endpoint to Playwright,
Puppeteer or an AI agent. It needs neither the desktop app nor a local browser — only a
**workspace key** with the `browsers` scope (app.wily.bot → Settings → Workspace keys; the
secret `wily_sk_…` is shown once). Remote browsers are in beta and off by default: a workspace
administrator turns them on.

```ts
import { chromium } from 'playwright';
import { RemoteBrowsers } from '@wilyhq/client';

await using remote = new RemoteBrowsers(); // WILY_API_KEY, or { apiKey: 'wily_sk_…' }
await remote.session({ timeout_s: 300 }, async (browser) => {
  const cdp = await chromium.connectOverCDP(browser.connect_url);
  const page = cdp.contexts()[0]?.pages()[0];
  await page?.goto('https://example.com');
  await cdp.close(); // disconnects; the session closes the browser after the callback
});
```

`Wily` and `RemoteBrowsers` are separate: `Wily.connect()` finds the app on this machine,
`RemoteBrowsers` talks to api.wily.bot. `await using` closes its HTTP pool, not the browsers.

## Operations

| call                            | what it does                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------- |
| `create(request, { wait })`     | starts a browser, waits until it runs (`wait: false` — `pending`); URLs are set  |
| `session(request, work)`        | create → `work(browser)` → close, including when `work` throws                   |
| `waitRunning(id)`               | polls a `pending` browser until it runs; an end on the way throws                |
| `get(id)`                       | one browser, without the URLs                                                    |
| `list(status?, { pageSize })`   | async iterator over every page, newest first; `'live'` — pending/running/closing |
| `close(id, { wait })`           | ends it (`released`); `wait: true` returns it ended                              |
| `closeAll()`                    | closes every live browser of the workspace — a cleanup after a crash             |
| `extend(id, seconds)`           | more seconds from now, within the ceiling for one browser's whole life           |
| `reconnect(id)`                 | a new token; the old URLs stop working and their client is cut off               |
| `pages(id)`                     | open tabs `{id, url, title}`, a few seconds behind                               |
| `navigations(id, { pageSize })` | async iterator over main-frame navigations, kept 14 days, without query strings  |
| `usage()`                       | browsers live now and minutes this month, against the limits                     |

The request (`browserRequestSchema`, checked before sending) has `timeout_s` (default 300, at
least 60, ceiling 1800 unless changed), `viewport` (`{width, height}`, 1…7680 px, default
1920×1080), `metadata` (up to 4 KB of JSON), `profile_id`, `persist_profile`, and a proxy:
`proxy_url` (your own, `socks5://user:pass@host:port`, `http://…` or `https://…`, not saved) or
`proxy_id` (one saved in the workspace). The proxy is set on the browser on the server: its login
never reaches the browser, and WebRTC's UDP goes through a SOCKS5 proxy (blocked over HTTP), so a
page never sees the server's address. Without one, the browser goes out from the server's own
data-centre address, which many sites answer with a captcha.

Without `profile_id` every browser wears a one-time persona: `os` (`windows11` by default,
`windows10`, `macos`, `linux`) gets a fresh fingerprint each time — screen, GPU, fonts, user agent —
and its time zone, language and position follow the address sites see; nothing is saved.
`browser.persona` says what it wears (`one_time`, `profile`, `none`). `os: 'none'` is the bare core,
a Linux server. Keep state between runs only when you need it: a cloud profile, below.

## The life of a browser

`pending` (about a second) → `running` → `releasing` (a few seconds) → `completed`, `timed_out`
or `failed`; `end_reason`: `released`, `timeout`, `idle`, `crashed`, `admin_stopped`, `limit`.

- Charged by the minute from `running` to its end: close it, do not leave it to `timeout_s`.
- Without a client for 60 s it ends as `idle`; reconnecting sooner with the same URL finds its tabs.
- One CDP client at a time. WebSocket close codes: `4409` another client is connected, `4401` the
  token is wrong or replaced or the browser is not running, `4410` the browser has ended.
- Playwright's `browser.close()` over CDP only disconnects; in Puppeteer use `disconnect()`.

## Profiles: stay signed in

With `profile_id` the browser wears a **cloud** profile of the workspace: its fingerprint (OS,
screen, fonts, user agent) and newest cookies. With `persist_profile: true` its cookies become
the profile's newest state at a regular end; the next browser — remote or in the desktop app —
starts signed in. Wait for the end before reusing the profile:
`await remote.close(id, { wait: true })`. A profile in use elsewhere is a `ConflictError` with
`reason === 'profile_in_use'`; a local one — `UsageError`,
`reason === 'browser_profile_unsupported'`. A profile with its own proxy goes out through it
(another proxy with it is the same `UsageError`); its time zone, language and position follow the
exit of the proxy the browser uses.

## Live view

`browser.live_url` is a page with the browser's screen that takes clicks and keys: open it or
embed it in an `<iframe>` of any https page. Watching does not take the CDP client's place.
Both URLs carry the browser's token — treat them as passwords; they are non-enumerable on
`RemoteBrowser` and `Connection`, so logging or `JSON.stringify` does not print them.

## Files

A download the browser starts by itself stays on the server and is deleted with it. Fetch files
through the page: `page.request.get(url)` sends the browser's cookies and returns the bytes.

## Limits and errors

| limit (default)              | when reached                                                            |
| ---------------------------- | ----------------------------------------------------------------------- |
| 2 browsers at once           | `LimitError`, `details.kind === 'browsers_concurrent'`                  |
| 10 new browsers a minute     | `LimitError`, `details.kind === 'browser_rate'`                         |
| 1200 browser-minutes a month | `LimitError`, `details.kind === 'browser_minutes'`                      |
| 1800 s for one browser       | `ConflictError`, `reason === 'browser_timeout_limit'`, `details.left_s` |
| the server is full           | `UnavailableError`, `reason === 'browser_capacity'`; retry in a minute  |

Every server error carries the server's code in `reason` and its `details`. `DeniedError` with
`reason === 'browsers_not_enabled'`: ask the workspace's administrator for access. The browser
cannot reach private or loopback addresses or the wily server; some domains are blocked
(`ERR_NAME_NOT_RESOLVED`); CDP methods that reach the machine rather than the page are refused.

## AI agents

Stagehand **v3** attaches with `localBrowserLaunchOptions: { cdpUrl: browser.connect_url }`.
Stagehand v4 does not work yet: it loads its own extension from a local path
(`Extensions.loadUnpacked`), which a remote browser cannot reach.

## Examples

| script                                                  | Browserbase scenario it matches                             |
| ------------------------------------------------------- | ----------------------------------------------------------- |
| [remote-quickstart.ts](examples/remote-quickstart.ts)   | create a session, Playwright, screenshot and PDF            |
| [remote-puppeteer.ts](examples/remote-puppeteer.ts)     | the same with Puppeteer                                     |
| [remote-reconnect.ts](examples/remote-reconnect.ts)     | keep-alive, take over with a new token, extend              |
| [remote-parallel.ts](examples/remote-parallel.ts)       | concurrency within the limit, waiting out `LimitError`      |
| [remote-profile.ts](examples/remote-profile.ts)         | contexts: a persisted sign-in, plus a fingerprint           |
| [remote-live-view.ts](examples/remote-live-view.ts)     | live view in an iframe, a person in the loop                |
| [remote-download.ts](examples/remote-download.ts)       | downloads through the page, with its cookies                |
| [remote-inspect.ts](examples/remote-inspect.ts)         | observability: live browsers, tabs, navigations, usage      |
| [agent/remote-agent.ts](examples/agent/remote-agent.ts) | an AI agent (Stagehand v3 + Claude), its own `package.json` |
