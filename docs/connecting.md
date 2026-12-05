# Connecting and sign-in

```ts
await using wily = await Wily.connect();
await using moved = await Wily.connect({ dataDir: '/path/to/wily' });
await using socket = await Wily.connect({ socket: '/path/to/wily.sock' });
await using tcp = await Wily.connect({ port: 47123, token: 'from desktop.json' });
```

Automatic discovery reads `desktop.json`; prefers its socket/pipe, otherwise loopback
TCP with its Bearer token. Windows pipe names (`\\.\pipe\wily-…`) work as `socket`.
Never expose the app API outside this machine or pass its token to a webpage.

| OS      | default directory                                 |
| ------- | ------------------------------------------------- |
| macOS   | `~/Library/Application Support/bot.wily.wily`     |
| Windows | `%APPDATA%\wily\wily\data`                        |
| Linux   | `$XDG_DATA_HOME/wily`, else `~/.local/share/wily` |

`WILY_DATA_DIR` overrides the directory. Relative `XDG_DATA_HOME` is ignored.
Explicit TCP requires a token and always connects to `127.0.0.1`. `connect` reads discovery
but connects lazily; `app.health()` verifies reachability.

Every method returns a Promise. `await using` closes the client's pool, **not browsers**.
Use `profiles.running` or explicitly stop browsers you launch.

| App method                                        | result                                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------------------- |
| `health()`                                        | app, version, pid                                                            |
| `authStatus()`                                    | signed_in, source, expires_at, device_login                                  |
| `whoami()`                                        | sub, email, name                                                             |
| `loginDevice()`                                   | user_code, verification_uri, verification_uri_complete, expires_in, interval |
| `waitSignedIn({ timeoutMs, intervalMs, signal })` | signed-in status; rejects on denied/expired/failed                           |
| `logout()`                                        | sign this machine out                                                        |
| `openapi()`                                       | local API OpenAPI object; UnsupportedError on older apps                     |

The app itself polls the device authorization server. The library polls only local status.
See [sign-in.ts](examples/sign-in.ts). Normal HTTP timeout: 30 seconds; connection: 5 seconds;
launch: 10 minutes. `connect({ timeoutMs })` changes normal requests.
Wait deadlines and intervals are in **milliseconds**, unlike Python's seconds.

# Account and machine status

`wily.app.workspace()` returns plan, limits and usage; `devices()` returns the account's
device list. `cores()` lists builds, `coreChangelog(id)` returns public release notes;
`coreChannel(name, enabled)`, `installCore(id)` and `removeCore(id)` manage builds.
`settings()`, `setSetting(key, value)` (`null` resets) and `syncSettings()` use the local API.
`refreshCores()`, `coreStatus(id)`, `launchCore(id, options?)`, `renameDevice(id, name)`,
`revokeDevice(id)`, `checkUpdate(channel?)` and `applyUpdate(channel?)` cover the remaining
machine operations. `applyUpdate` replaces the installed program: inspect `checkUpdate` first.
These methods require a running app. A core download may take minutes.
