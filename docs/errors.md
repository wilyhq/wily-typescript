# Errors

Local input validation throws ZodError, with field paths. Successful but malformed API
responses also fail schema validation rather than being cast to trusted DTOs.

All app/transport errors extend WilyError (`code`, `exitCode`, `status`, `message`):

| Class              | code           | CLI exit |
| ------------------ | -------------- | -------- |
| WilyError          | failure        | 1        |
| UsageError         | usage          | 2        |
| AuthRequiredError  | auth_required  | 3        |
| NetworkError       | network        | 4        |
| NotFoundError      | not_found      | 5        |
| ConflictError      | conflict       | 6        |
| DeniedError        | denied         | 7        |
| UnsupportedError   | unsupported    | 8        |
| UnavailableError   | unavailable    | 9        |
| LeaseRequiredError | lease_required | 10       |
| LimitError         | limit          | 1        |

`RemoteBrowsers` errors come from the wily server and map by HTTP status to the same classes
(401 AuthRequiredError — the key is wrong or expired, 403 DeniedError, 404 NotFoundError,
409 ConflictError, 422 UsageError, 429 LimitError, 503 UnavailableError, unreachable
NetworkError). `reason` holds the server's own code (`browsers_not_enabled`, `profile_in_use`,
`browser_capacity`, …) and `details` its extra fields (`kind`, `used`, `limit`, `left_s`). Both
are empty for errors of the app. See [remote browsers](remote-browsers.md).

```ts
import { ConflictError } from '@wilyhq/client';

try {
  await wily.profiles.update(current, { notes: 'ready' });
} catch (error) {
  if (error instanceof ConflictError) {
    // Re-read, merge, retry. Do not silently overwrite.
  } else {
    throw error;
  }
}
```

Unknown server codes use WilyError, matching the Python SDK. Missing/dead discovery,
connection errors and timeouts use UnavailableError. AbortSignal cancellation preserves
the caller's reason. The HTTP client never follows redirects and never retries mutating
operations automatically. Unstructured response bodies are not included in error messages,
as they could contain credentials.

## Starting Desktop and installing a core

If Desktop is stopped, `UnavailableError` explains how to start it on this OS: open Wily with `open -a wily` on macOS, open Wily from Start on Windows, or keep `wily serve` running in a separate terminal on Linux if the CLI is installed.

If profile launch reports no installed core, open **Browser cores → Download** in Desktop. From the CLI, run `wily --local cores list`, then `wily --local cores install <id>` with a compatible ID from the list. Wait for installation before launching again. This remains a `ConflictError`.
