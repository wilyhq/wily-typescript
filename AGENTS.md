# Contributing

This repository is public. No private hosts, credentials, customer data or internal paths
in code, documentation or commits.

Read docs/architecture.md before adding modules and docs/development.md for the gates.
For agents using the SDK against a real account or browser, read docs/agents.md first.
Repository tests do not require either.
Run `npm run check` before pushing. DTO rules belong in Zod schemas. Keep app/proxies/profiles
independent. Cover TCP and the OS's IPC transport; do not replace integration tests with fetch mocks.
Change public API, guides and runnable examples together.
Business operations must be testable without UI: if an action exists only in the desktop window,
expose and test it via local API, Python and TypeScript clients, and `wily` CLI on isolated data.
Use GUI tests separately for clicks/layout; never convert a person's real profile in tests.

Runtime is Node 24.11+, ESM. Native TS7 checks are deliberately separate from the TS6 AST
dependency for tools: see docs/tooling.md. Never let architecture checks silently cruise zero files.
