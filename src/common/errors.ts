/** What the wily server adds to an error; the desktop app sends neither. */
export interface ServerErrorOptions extends ErrorOptions {
  /** The server's own code, finer than the class: `browser_capacity`, `profile_in_use`, … */
  reason?: string | undefined;
  details?: Record<string, unknown> | undefined;
}
export class WilyError extends Error {
  readonly code: string = 'failure';
  readonly exitCode: number = 1;
  readonly reason: string | undefined;
  readonly details: Record<string, unknown>;
  constructor(
    message: string,
    readonly status?: number,
    options?: ServerErrorOptions,
  ) {
    super(message, options);
    this.name = new.target.name;
    this.reason = options?.reason;
    this.details = options?.details ?? {};
  }
}
export class UsageError extends WilyError {
  override readonly code = 'usage';
  override readonly exitCode = 2;
}
export class AuthRequiredError extends WilyError {
  override readonly code = 'auth_required';
  override readonly exitCode = 3;
}
export class NetworkError extends WilyError {
  override readonly code = 'network';
  override readonly exitCode = 4;
}
export class NotFoundError extends WilyError {
  override readonly code = 'not_found';
  override readonly exitCode = 5;
}
export class ConflictError extends WilyError {
  override readonly code = 'conflict';
  override readonly exitCode = 6;
}
export class DeniedError extends WilyError {
  override readonly code = 'denied';
  override readonly exitCode = 7;
}
export class UnsupportedError extends WilyError {
  override readonly code = 'unsupported';
  override readonly exitCode = 8;
}
export class UnavailableError extends WilyError {
  override readonly code = 'unavailable';
  override readonly exitCode = 9;
}
export class LeaseRequiredError extends WilyError {
  override readonly code = 'lease_required';
  override readonly exitCode = 10;
}
/** A workspace limit of the wily server (HTTP 429): `details` has `kind`, `used`, `limit`, `hint`. */
export class LimitError extends WilyError {
  override readonly code = 'limit';
  // Only the server raises it, never the app or the CLI: it takes no exit code of their table.
  override readonly exitCode = 1;
}

const errors: Record<string, typeof WilyError> = {
  usage: UsageError,
  auth_required: AuthRequiredError,
  network: NetworkError,
  not_found: NotFoundError,
  conflict: ConflictError,
  denied: DeniedError,
  unsupported: UnsupportedError,
  unavailable: UnavailableError,
  lease_required: LeaseRequiredError,
  limit: LimitError,
};
export function errorFor(
  code: string,
  message: string,
  status?: number,
  options?: ServerErrorOptions,
): WilyError {
  return new (errors[code] ?? WilyError)(message, status, options);
}
