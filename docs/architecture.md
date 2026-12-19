# Architecture

Four independent contexts (`app`, `proxies`, `profiles`, `remote-browsers`) and the `common`
shared kernel. `remote-browsers` talks to the wily server, not the app: its composition root is
`remote-browsers-client.ts` (`RemoteBrowsers`, a workspace key and `common/infrastructure/server.ts`),
separate from `client.ts` (`Wily`, the app's door).

- `domain.ts`: Zod DTOs, response schemas and model behaviour; no IO imports.
- `application.ts`: public operations, validation, orchestration. Depends on ports, not IO.
- `ports.ts`: interfaces for JSON API, clock and browser host.
- `infrastructure/`: Undici, OS discovery, files, process lookup, CDP.
- `client.ts`: composition root; creates one owned pool and wires dependencies.
- `index.ts`: explicit public surface.

JSON from IO stays unknown until a schema parses it. Requests are strict; responses ignore
unknown keys for forward compatibility. Request and response types are inferred from schemas.
Wire field names remain snake_case to make comparison to the app/Python contracts easy.
Models are shallow-frozen; nested arrays are not deeply immutable.

The shared LocalApi port is deliberately small; each context owns its endpoint paths and
schemas. Clock and BrowserHost are injectable for deterministic lifecycle tests.

dependency-cruiser enforces context independence, acyclic imports, domain purity and applications
not importing infrastructure. Knip checks unused exports/dependencies. Transport tests use
the actual Undici pool against real HTTP servers, over TCP and the host OS's IPC endpoint.
CDP tests use an actual WebSocket server; the protocol is not hand-implemented.
