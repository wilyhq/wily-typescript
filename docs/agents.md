# Agent guide: using the TypeScript SDK

For agents automating Wily, not modifying the SDK. Contributors must first read
[AGENTS.md](../AGENTS.md), then [development](development.md) and [architecture](architecture.md).
The deliberate TS7-native / TS6-AST split is explained in [tooling](tooling.md); do not
remove the compatibility compiler as an apparent duplicate.

## Scope and preflight

Node.js 24.11+, ESM. The SDK connects to an **already running** Wily desktop app or `wily serve`.
It does not install/start the app, install a browser core, or bypass account sign-in.
It is a local app client, not a direct cloud API client. Proxies and profiles belong to the
signed-in workspace; their mutations affect real data. See [connecting](connecting.md).

After `npm ci` in the checkout, run the read-only example:

```sh
node docs/examples/quickstart.ts
```

In a consumer project with the SDK installed:

```ts
import { Wily } from '@wilyhq/client';

await using wily = await Wily.connect();
const health = await wily.app.health();
const status = await wily.app.authStatus();
console.log(health.app, health.version, status.signed_in);
```

This sequence verifies discovery, reachability and local sign-in state without creating records
or launching a browser. Use `whoami()` only when you need to verify the account; do not put
personal account information into public logs.

If unavailable, ask the operator to start Wily; do not start a competing app instance automatically.
If signed out, ask for authorization before starting device login. The person must confirm the code:
`loginDevice()` → show its verification link/code → `waitSignedIn({ timeoutMs: code.expires_in * 1000 })`.
The app polls the authorization server; the SDK polls local status. Never call `logout()` as a probe.

## Choose the operation

All methods below are under a connected `wily` and return Promises. Full signatures and validation
rules remain in the linked guides; do not invent routes or fields.

| Task                                     | Method                                                                   | Guide / runnable example                                          |
| ---------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Verify connection and account            | `app.health()`, `app.authStatus()`, `app.whoami()`                       | [quickstart.ts](examples/quickstart.ts)                           |
| Authorize this machine                   | `app.loginDevice()`, `app.waitSignedIn()`                                | [sign-in.ts](examples/sign-in.ts)                                 |
| Read the app's API contract              | `app.openapi()`                                                          | [connecting](connecting.md)                                       |
| Locate an existing proxy                 | `proxies.list()`, `get(id)`, `find(exactName)`                           | [proxies](proxies.md)                                             |
| Check a provider before saving           | `proxies.checkDraft(draft)`                                              | [proxies.ts](examples/proxies.ts)                                 |
| Create/change/delete a proxy             | `proxies.create()`, `update()`, `delete()`                               | [proxies.ts](examples/proxies.ts)                                 |
| Parse a pasted proxy list without saving | `proxies.importText(text)`                                               | [proxies](proxies.md)                                             |
| Locate an existing profile               | `profiles.list(filter)`, `get(id)`, `find(exactName)`                    | [profiles](profiles.md)                                           |
| Safely change a profile                  | `current = await profiles.get(id)` → `profiles.update(current, changes)` | [profiles.ts](examples/profiles.ts)                               |
| Clone, trash or restore                  | `profiles.clone(id)`, `delete(id)`, `restore(id)`                        | [profiles](profiles.md)                                           |
| Manage folders                           | `profiles.folders()`, `createFolder()`, `deleteFolder()`                 | [profiles.ts](examples/profiles.ts)                               |
| Launch and own a browser lifetime        | `profiles.running(id, async devtools => result)`                         | [launch-playwright-short.ts](examples/launch-playwright-short.ts) |
| Launch/CDP/stop explicitly               | `profiles.launch()`, `devtools()`, `stop()`                              | [launch-playwright.ts](examples/launch-playwright.ts)             |
| Attach without launching                 | `profiles.attach(id)`                                                    | [attach-running.ts](examples/attach-running.ts)                   |
| Get a profile's server-resolved proxy    | `profiles.proxy(id)`                                                     | [profiles](profiles.md#the-profiles-proxy)                        |

`find` requires exactly one exact-name match; it raises `NotFoundError` for both zero and multiple
matches. Inspect `list()` and ask which id to use when ambiguous. Never select the first row.
A failed `find` alone is not proof that no matching object exists.

## Permissions and safe defaults

- Search before creating a record. Only create when the user's task calls for it; do not silently
  reuse or modify a merely similar record.
- Keep imports in their default `{ dryRun: true }`. Saving with `{ dryRun: false }` requires
  authorization for that write, not just for parsing.
- An explicit user request can authorize a mutation. If its object, workspace, scope or destructive
  effect is unclear, stop and ask. Do not delete/trash/restore/clone records or change folders as
  incidental cleanup. Delete/trash is still a mutation even when reversible.
- `check`/`checkDraft` can contact the provider/server; they are not offline validation.
  `proxyDraftSchema.parse(input)` validates locally without a request.
- `proxies.ts` and `profiles.ts` mutate real account data. Never use them as smoke tests.
  Library tests use a fake app; see [development](development.md).

## Browser ownership and cleanup

- `running(id, work)` launches a browser and attempts to stop it after the callback, including
  when work or CDP discovery fails. Use it only when the task authorizes a launch and you own that lifetime.
- `attach(id)` discovers a browser already running **on this machine**. It does not launch one.
  Do not stop it unless the user authorized that; the attach example leaves it running unless
  `--stop` is passed.
- `await using wily` / `wily.close()` closes the SDK's HTTP pool, not browsers.
- Playwright's `browser.close()` on a CDP connection disconnects Playwright; it is not Wily's stop.
  `profiles.stop()` sends CDP `Browser.close` and waits for the app's stopped state.
- Connect Playwright with `connectOverCDP(devtools.httpUrl)` to Wily's existing browser and
  context; do not call Playwright's `launch()`. Open a new tab instead of taking the first
  existing browser/UI tab. No `playwright install` is needed for Wily's browser.
- Aborting callback work does not abort `running` cleanup. If work and cleanup both fail,
  `AggregateError` retains both errors. Report cleanup failure and re-read profile state;
  do not declare a browser stopped or kill unrelated OS processes.

### Remote browsers

`RemoteBrowsers` needs a workspace key (`WILY_API_KEY`), not the app. Every browser takes one of
the workspace's few places and is charged by the minute until it ends: use `session(...)` or
close in `finally`; check `usage()` before starting several, and to test the key. A browser in
`list('live')` this script did not start belongs to a colleague — do not close it, and do not
call `closeAll()` unless the person asked for a cleanup. `connect_url` and `live_url` carry a
token: never log them.

## Secrets and contract details

- Never log discovery tokens, proxy passwords, credential-bearing URLs or complete request DTOs.
  Returned `Proxy.password`, `ProfileProxy.upstream` and the discovery door's token are non-enumerable,
  but explicitly reading/copying them still exposes the secret. Plain input DTOs are not redacted.
- For a safe proxy address, use `proxy.url({ withCredentials: false })`. `{session}` credentials are
  templates; use `(await profiles.proxy(profileId))?.upstream` for the server-filled provider URL.
  Treat that URL as a password. Reads of the profile's upstream credentials are journaled by the
  server; do not request them unless the task needs them.
- Methods/options use `camelCase`; API payload and response fields use `snake_case`.
  Timeout/poll options use **milliseconds**, unlike Python's seconds. Wire `expires_in`/`interval`
  remain seconds: multiply by 1000 when using them in wait options.
- DTO types come from Zod schemas; methods validate before I/O. Unknown request fields fail;
  unknown response fields are ignored. Timestamps/path fields remain strings.
- Omitted/`undefined` update fields are not sent; explicit `null` is sent to clear a field.
- Passing the freshly read `Profile` to `update` sends its ETag. Passing an id alone is unconditional:
  do not use that to bypass a concurrency conflict.

## Error recovery and retries

See [errors](errors.md) for every class and code.

| Failure                                    | Next action                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------- |
| ZodError                                   | Fix input/schema mismatch; do not retry the same invalid request                      |
| `UnavailableError`                         | Check app/discovery; a timed-out write may already have succeeded                     |
| `AuthRequiredError` / `LeaseRequiredError` | Ask for authorized sign-in / restore online access; do not loop login                 |
| `DeniedError`                              | Stop the authorization flow; do not retry it without the person's decision            |
| `NotFoundError`                            | Check id/name/ambiguity; do not automatically create a replacement                    |
| `ConflictError`                            | Re-read state; for ETag conflicts merge the requested change, never blindly overwrite |
| `UnsupportedError`                         | Explain the missing feature/app update; do not invent an alternative endpoint         |
| `NetworkError`                             | Consider a bounded retry for reads; reconcile uncertain writes first                  |
| AbortSignal cancellation                   | Respect the caller's reason; reconcile any in-flight mutation before restarting       |

Do not blindly repeat create, clone, import-save or launch after a timeout/disconnect: the app may
have completed the operation. Read back the known id/state or search for the result first. If you
cannot determine the outcome unambiguously, ask the user instead of risking duplicate records or
browsers. Do not promise that transport failures mean a write was rolled back.
