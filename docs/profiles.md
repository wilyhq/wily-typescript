# Profiles

For `prepareNetwork`, `networkStatus`, `cancelNetwork`, and network policy options,
see [Network sessions](network-sessions.md).

| Method                                                                                 | result                                                                                       |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `list({ q, folder_id, tag, proxy_id, trash })`                                         | Profile[]                                                                                    |
| `get(id)` / `find(exactName)`                                                          | Profile                                                                                      |
| `create(draft = {})` / `update(profileOrId, changes)`                                  | Profile                                                                                      |
| `delete(id)` / `restore(id)` / `clone(id, cookies?)`                                   | trash / restore / copy (optionally with saved state)                                         |
| `batch(body)` / `defaults()` / `setDefaults(fields)`                                   | mass creation and new-profile defaults                                                       |
| `stopById(id)`                                                                         | ask the app to stop a local run without CDP                                                  |
| `folders()` / `createFolder(name)` / `renameFolder(id, name)` / `deleteFolder(id)`     | folder operations                                                                            |
| `cookies(id, values?)` / `exportCookies(id)` / `importCookies(id, cookies, replace?)`  | read/export/import cookies                                                                   |
| `deleteCookies(id, keys)` / `clearCookies(id)`                                         | remove selected/all cookies                                                                  |
| `snapshots(id)` / `restoreSnapshot(id, snapshotId)` / `stateAccess(id, page?, limit?)` | state history                                                                                |
| `importText(csv, dryRun = true)` / `bulk(action, ids, fields?)`                        | CSV preview/import and mass changes                                                          |
| `launch(id)`                                                                           | Launch: profile_id, core, pid, executable, user_data_dir, session_id, proxy_server, warnings |
| `devtools(launch, waitOptions)`                                                        | DevTools: port, browser_path, httpUrl, wsUrl                                                 |
| `attach(id)`                                                                           | RunningBrowser on this machine: profile_id, pid, user_data_dir, devtools, proxy_server       |
| `proxy(id)`                                                                            | ProfileProxy or null                                                                         |
| `stop(launchOrRunningBrowser, waitOptions)`                                            | stopped Profile                                                                              |
| `running(id, async devtools => result, waitOptions)`                                   | callback result; always attempts stop                                                        |

```ts
const profile = await wily.profiles.create({
  name: 'shop',
  os: 'windows11',
  webrtc: 'proxy',
  tags: ['shop'],
  start_url: 'https://wily.bot/',
  launch_args: ['--start-maximized'],
});
const current = await wily.profiles.get(profile.id);
await wily.profiles.update(current, { notes: 'ready', languages: ['de-DE', 'en-US'] }); // If-Match
```

`create()` now explicitly creates a **local** profile like Desktop; pass `local: false` to
create a cloud profile (quota applies). `languages` is an ordered list of 1–10 BCP 47 tags;
set `languages: null` to reset to automatic.

Cookie reads with values and exports are audited. Import with `replace = true` replaces all
cookies; deleting or clearing cannot be undone without a saved state. `bulk` supports `move`
(`folder_id`), `add_tags`/`remove_tags` (`tags`), `set_proxy` (`proxy_id`), `trash` and `restore`.
`importText` previews CSV by default; pass `false` to create. The state and import methods return
the local API's JSON documents; use synthetic profiles when testing destructive actions.

Updating with a Profile carries its ETag and raises ConflictError on concurrent changes;
passing an id is unconditional. Unset fields are omitted, null clears a field.
`core` picks a catalog browser core; `local: true` keeps state on this device, while
`local: false` uses cloud state and counts against its quota. Changing cloud to local
permanently deletes cloud snapshots, cookies and site state rather than copying them to this
device. Only do that after explicit consent, and pass the current Profile for ETag protection:

```ts
const current = await wily.profiles.get(id);
const changed = await wily.profiles.update(current, { core: 'wily-159-0045-mac-arm64' });
// After confirming that deletion of cloud snapshots is intended:
const local = await wily.profiles.update(changed, { local: true });
if (!local.local) throw new Error('conversion did not complete');
```

Response fields use the app's `snake_case`; JS methods use `camelCase`.
Timestamps remain ISO strings (no implicit Date conversion). `running`/`trashed` are booleans.

DTOs validate UUIDs, names, tags, OS (macos/windows11/windows10/linux), WebRTC
(proxy/off/real), locale syntax, timezone syntax, HTTP(S) start_url, up to 500 bookmarks,
and up to 50 launch switches, each at most 200 characters.
Switches Wily owns or that weaken isolation are rejected, including remote-debugging-_,
proxy-_, user-data-dir, load-extension, no-sandbox, headless, user-agent and lang.
Unknown request keys fail locally.

## Browser lifetime

Launch requires an installed core and a signed-in app. Connect Playwright with `connectOverCDP`,
not `launch`. Open your own page in the existing browser context.

The local API has `POST /v1/profiles/{id}/stop`. The SDK's `stop` verifies the DevTools browser target,
sends `Browser.close` over WebSocket, then polls the app until it reports stopped.
`browser.close()` on Playwright's CDP connection only disconnects Playwright.
`running` also cleans up if CDP discovery or your callback fails. If both work and cleanup
fail, AggregateError retains both errors. Aborting work does not abort cleanup.

`WaitOptions`: timeoutMs (default 30_000), intervalMs, signal. Always use positive finite
timeouts/intervals. `attach` validates the profile UUID before reading its directory.
It checks the browser's `/json/version` against DevToolsActivePort; a stale file is not proof
that a browser is running. PID/proxy process inspection is best-effort: null if not visible.
Attach does not launch anything. Leave an attached browser running unless you own its lifetime.

## The profile's proxy

`proxy_server`: what the browser uses, often Wily's HTTP loopback forwarder; only available
while running in that app. `upstream`: provider URL, including credentials and a server-filled
sticky session. Never print it. Missing routes on older apps raise UnsupportedError, distinct
from a missing profile. Undici ProxyAgent supports HTTP(S) forwarders; do not pass it a SOCKS5 URL.

Full scripts: [launch](examples/launch-playwright.ts), [callback](examples/launch-playwright-short.ts),
[attach](examples/attach-running.ts).
