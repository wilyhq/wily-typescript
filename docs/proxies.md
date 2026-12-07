# Proxies

## Exit OS surveys

`concurrency: 1` sets the probe pool size (1–32). Increase it for faster sampling;
each slot opens a fresh connection per probe and waits one second before its next probe.
Provider URL requires `concurrency: 1`. Reports retain this setting; N remains the total
attempt budget, not N per slot. Cancellation stops pool refills and retains partial counts.

`surveyStart({ proxy_id, method: 'fixed', sample_count: 100 })` starts bounded sampling
through the running app. Approve provider traffic first. Supply exactly one `proxy_id`
or `draft`; methods are `fixed`, `session_id` and `provider_url`. Counts are 1–10,000.
Session mode requires exactly one explicit `{session}` marker. Provider URL requires
a saved isolated proxy, one closed associated profile and `confirmed: true`.
Reuse `request_id` when retrying a launch. Never blindly repeat unknown provider outcomes.

`surveys()`, `surveyGet(runId)`, `surveyCancel(runId)` and `surveyExport(runId, 'json'|'csv')`
return the app's JSON envelopes. The last ten reports stay local; cancellation retains
a partial result. Reports contain no credentials or IPs. Percentages include Unknown
responses but exclude connection failures. Linux/Android and Apple stay ambiguous;
an IP is not a physical device and may expose a gateway signature. Saved proxy settings
and profile OS do not change.

| Method                                      | result                                                   |
| ------------------------------------------- | -------------------------------------------------------- |
| `list()`                                    | Proxy[]                                                  |
| `get(id)` / `find(exactName)`               | Proxy; find rejects unless exactly one matches           |
| `create(draft)` / `update(id, changes)`     | Proxy                                                    |
| `delete(id)`                                | void                                                     |
| `check(id)` / `checkDraft(draft)`           | ProxyCheck with ok, exit_ip, exit_country, latency_ms    |
| `checkLocal(id)` / `checkDraftLocal(draft)` | local probe with `report`: complete JSON journal or null |
| `importText(text, { dryRun: true })`        | server report; dry-run is the default                    |

```ts
const proxy = await wily.proxies.create({
  name: 'de-1',
  protocol: 'socks5',
  host: 'gate.example.net',
  port: 1080,
  username: 'customer-{session}',
  password: 'secret',
  country: 'de',
});
await wily.proxies.update(proxy.id, { notes: 'checked' }); // Only notes is sent.
```

DTOs are Zod schemas, with TypeScript types derived from the same schema.
`proxyDraftSchema.parse(input)` validates explicitly; methods also validate before I/O.
Unknown request fields fail, unknown response fields are ignored.

- name: trimmed, 1–200 characters; host: 1–253, no whitespace, slash, colon, @.
- port: integer 1–65535 (strings are not coerced).
- protocol: http / https / socks5.
- kind: residential / mobile / datacenter / isp / unknown.
- country: two letters, normalized to uppercase.
- rotate_url: HTTP(S); credentials: max 1000 characters.
- Omitted/undefined update fields are not sent; explicit null is sent to clear a field.

Returned Proxy objects are frozen. `alive` is null until checked.
`has_rotate_url` and `usage_30d_bytes` mirror the UI. Server checks and local checks use
different network paths; a local report includes summary, events and check_id and may include
connection details. Share it deliberately.
`url()` percent-encodes credentials; `url({ withCredentials: false })` omits them.
If credentials contain `{session}`, `url()` refuses to connect with the template:
use `(await wily.profiles.proxy(id))?.upstream`, filled by the server per profile.

`password` and ProfileProxy's `upstream` are non-enumerable and omitted from inspection/JSON.
They remain deliberately readable properties. Never log request DTOs or credential-bearing URLs.
The transport does not log requests.

### Local diagnostic timing

`checkLocal(id)` and `checkDraftLocal(draft)` retain the original object envelope
with a nullable `report`. Parse a non-null report explicitly with exported
`diagnosticReportSchema.parse(result['report'])` for `DiagnosticReport` typed access.
Optional `timing` contains monotonic microseconds measured locally, separate attempts
and nullable phase intervals. Null is not zero; legacy journals omit timing.
Do not sum overlapping phases or confuse local timing with server latency.
The report summary's country/city describe this echo IP, never configured geography.
Server `ProxyCheck` exposes nullable `exit_city` as well.
