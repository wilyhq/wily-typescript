export class WilyError extends Error {
  readonly code: string = 'failure';
  readonly exitCode: number = 1;
  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = new.target.name;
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
};
export function errorFor(code: string, message: string, status: number): WilyError {
  return new (errors[code] ?? WilyError)(message, status);
}
