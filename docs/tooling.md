# Tooling decisions — 2026-12-02

Versions were checked against the npm registry's stable tags and the official docs.
Exact runtime/tool versions and all transitive resolutions are committed in package-lock.json.
No prerelease compiler, framework or experimental lint backend is required.

| Choice                               | Reason / alternatives                                                                                                                                                                                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node 26 LTS; minimum supported 24.11 | native TS example execution, WebSocket, async resource management; CI checks both Node 24 and 26                                                                                                                                                                             |
| Undici 8.14                          | owned connection pool, native Unix socket and Windows pipe via socketPath, bounded responses, timeouts and cancellation. Node's HTTP engine, without fetch Response wrapping. Ky is a good fetch wrapper but does not itself solve IPC. Axios adds no needed capability here |
| Zod 4.6                              | one source for DTO validation and inferred types; normalization, precise errors, strict request keys. TypeBox/Ajv are useful for JSON-Schema-first systems; Valibot for browser bundle size. This is a Node SDK, with a small number of schemas                              |
| TypeScript 7.0.2                     | native compiler for strict checks; noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitOverride                                                                                                                                                                  |
| tsdown 0.23                          | Rolldown library build + declaration output. ESM-only is intentional; no dual-package hazard                                                                                                                                                                                 |
| Oxlint 1.96 + tsgolint 7.0.2009      | native lint plus type-aware unsafe-value and Promise checks. tsrs is newer but not needed to adopt a just-announced backend                                                                                                                                                  |
| Oxfmt 0.81                           | unified fast formatting; pre-1.0, pinned and checked in CI                                                                                                                                                                                                                   |
| Vitest 5.1 + V8 coverage             | unit, contract, real transport and lifecycle tests; coverage thresholds gate CI                                                                                                                                                                                              |
| dependency-cruiser 18.9              | architectural boundaries, cycles and unresolved imports                                                                                                                                                                                                                      |
| Knip 6.50                            | unused code and dependencies                                                                                                                                                                                                                                                 |
| publint + Are The Types Wrong        | validates packaged JS/type exports, not just source compilation                                                                                                                                                                                                              |

## A measured compatibility exception

dependency-cruiser 18.9 cannot use the stable TypeScript 7.0 compiler API (it supports
classic TS through 6.x and the upcoming 7.1 API). Therefore `typescript` 6.0.3 is installed
for AST consumers/declaration generation, and the stable native compiler is installed as
the explicit npm alias `typescript-native`. `npm run typecheck` invokes that native binary.
This avoids both silently skipping architecture analysis and adopting TypeScript 7.1 beta.
Remove the extra compiler once stable TS 7.1 is supported.

The unbound-method lint rule is disabled **only in tests**, where `vi.mocked(port.method)`
passes a mock reference to Vitest, not an unbound method invocation.

## Sources

- [Undici client, IPC socketPath and pool](https://github.com/nodejs/undici/blob/main/docs/docs/api/Client.md)
- [Undici versions, Node compatibility and benchmarks](https://github.com/nodejs/undici)
- [Zod 4 design and benchmarks](https://zod.dev/v4)
- [tsdown getting started](https://tsdown.dev/guide/getting-started)
- [Oxlint type-aware linting/backends](https://oxc.rs/docs/guide/usage/linter/type-aware.html)
- [Vitest coverage](https://vitest.dev/guide/coverage.html)
- [TypeScript releases](https://github.com/microsoft/TypeScript/releases)

Upstream benchmarks justify examining these tools; they are **not** benchmarks of this SDK.
