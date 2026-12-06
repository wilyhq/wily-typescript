# Network Sessions

Proxy `session_control` and profile `network_policy` are separate settings.
Session control supports `none`, a `{session}` credential template (`session_id`),
or a provider control URL (`provider_url`). A provider URL also needs its scope
(`profile`, `shared`, or `unknown`) and cooldown configured.

Profile OS policies are `match_required`, `rotate_for_match`, `warn`, and `skip`.
Recovery policies are `ask`, `new_session`, and `keep`. Recovery can operate with
OS matching set to `skip`.

```ts
await wily.profiles.prepareNetwork(profileId);
await wily.profiles.networkStatus(profileId);
await wily.profiles.cancelNetwork(profileId);
```

Preparation never launches a browser. `force: true` requests a new session even
when the current exit is healthy and requires `confirmed: true`. Set confirmation
only after the person approves a possible IP change. A provider URL can affect
other profiles and clients outside Wily. Known affected Wily profiles must be closed.

Cancellation stops further checks, but a provider request already sent may finish.
Do not automatically replay provider requests after pending or unknown outcomes.

Low-level `wily.proxies.session(id, request)` exposes reserve, accept, cancel,
rotate, and rotate-shared. Reuse the operation ID for retries of the same operation;
never log credentials or session IDs. Prefer profile preparation for ordinary use.
