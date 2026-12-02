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
