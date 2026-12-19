# Python parity

Reference: [wilyhq/wily-python](https://github.com/wilyhq/wily-python), commit
`398ba5a` (reviewed 2026-12-02). This SDK follows its local app API; `RemoteBrowsers` follows the server's browsers API.

| Python                                                                   | TypeScript                                                       |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Wily.connect; close/context manager                                      | await Wily.connect; close/await using                            |
| app health/auth_status/whoami/login_device/wait_signed_in/logout/openapi | health/authStatus/whoami/loginDevice/waitSignedIn/logout/openapi |
| proxies list/get/find/create/update/delete/check/check_draft/import_text | list/get/find/create/update/delete/check/checkDraft/importText   |
| proxies check_local/check_draft_local (raw dict envelope)                | checkLocal/checkDraftLocal (raw object envelope)                 |
| DiagnosticReport.model_validate(result['report'])                        | diagnosticReportSchema.parse(result['report'])                   |
| ProxyCheck.exit_city                                                     | ProxyCheck.exit_city                                             |
| profiles list/get/find/create/update/delete/restore/clone                | same names                                                       |
| folders/create_folder/delete_folder                                      | folders/createFolder/deleteFolder                                |
| launch/devtools/attach/proxy/stop                                        | same names                                                       |
| with profiles.running(id)                                                | await profiles.running(id, callback)                             |
| pydantic DTOs                                                            | Zod schemas + inferred types                                     |
| enum members                                                             | string literal unions                                            |
| seconds                                                                  | milliseconds in wait and timeout options                         |
| datetime/Path                                                            | ISO strings/path strings                                         |
| entity equality by id                                                    | ordinary JS identity; compare .id explicitly                     |
| frozen pydantic models                                                   | shallow-frozen output models                                     |
| Proxy.url(with_credentials=False)                                        | Proxy.url({ withCredentials: false })                            |
| DevTools.http_url/ws_url                                                 | DevTools.httpUrl/wsUrl                                           |
| Proxy.password/ProfileProxy.upstream hidden from repr                    | non-enumerable properties, omitted from JSON/inspection          |
| RemoteBrowsers(api_key=…); context manager closes the HTTP client        | new RemoteBrowsers({ apiKey }); await using                      |
| remote.create/get/extend/reconnect/pages/usage/close_all                 | create/get/extend/reconnect/pages/usage/closeAll                 |
| with remote.session(**fields) as browser                                 | await remote.session(request, async (browser) => …)              |
| remote.list(status) / remote.navigations(id): iterators                  | async iterators (for await)                                      |
| close(id, wait=True); create(wait=False)                                 | close(id, { wait: true }); create(request, { wait: false })      |
| RemoteBrowser.connect_url/live_url hidden from repr                      | non-enumerable getters                                           |
| LimitError; WilyError.reason/details                                     | same                                                             |

All seven Python app examples and all eight `remote_*` examples have TypeScript counterparts;
`remote-puppeteer.ts` is TypeScript-only, and the agent example uses Stagehand v3 here and
browser-use in Python. Attach process metadata is best-effort
with ps-list; supported switch forms are covered by tests. Linux/Windows transport behaviour
is checked by CI; no claim is made that every Wily app release exists on every OS.

On Windows, command lines come from PowerShell/CIM because ps-list only returns process names.
Process lookup is tested with a real child process and a profile path containing spaces.

Tests use a fake app with the reference wire shapes. Live-app health smoke testing is read-only
and can be run with quickstart; full live create/launch tests require an explicitly configured
account and are not run automatically against a user's workspace.
