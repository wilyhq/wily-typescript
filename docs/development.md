# Development

Use Node 24.11+ (Node 26 LTS, 26.13.1 pinned in .node-version) and npm. `npm ci` builds the ESM package
using prepare, so examples can import the same package exports as consumers.

```sh
npm ci
npm run check
```

| Command               | Gate                                                                          |
| --------------------- | ----------------------------------------------------------------------------- |
| format:check / format | Oxfmt check / write                                                           |
| lint                  | Oxlint + tsgolint; unsafe values, unhandled Promises, correctness, complexity |
| typecheck             | native TypeScript 7 strict checks including tests and examples                |
| imports               | dependency-cruiser architecture boundaries                                    |
| unused                | Knip exports/dependencies                                                     |
| test / test:watch     | Vitest                                                                        |
| test:coverage         | all source files; 90% statements/lines/functions, 80% branches                |
| build                 | tsdown ESM + declarations + source map                                        |
| package:check         | publint and attw against a packed package                                     |

CI repeats the full gate on macOS, Windows and Linux with Node 24 and 26.
Every integration test runs against both TCP and IPC (Unix socket on macOS/Linux,
named pipe on Windows). No account, external network or Wily installation is required.
Tests never mutate a real workspace. `tests/real-server.test.ts` starts one remote browser on
the real server only with `WILY_REAL_SERVER=1` and `WILY_API_KEY` (a browser-minute); it is
skipped otherwise. Browser lifecycle tests speak real WebSocket CDP
to a fake browser. `@ts-expect-error` assertions are also checked by the native compiler.

Update public methods, relevant guide, example and parity table together.
Keep validation in schemas, IO in infrastructure, and export public names from src/index.ts.
Do not add blanket type assertions, unsafe any, or ignored rules without explaining why.

The CI packaging smoke test installs the tarball into an empty project and imports it,
catching dependencies accidentally available only in the checkout.

Release to npm is deliberately **not automatic**: first confirm the package name,
review the API and configure npm trusted publishing. GitHub installation is supported
without publishing to npm.
