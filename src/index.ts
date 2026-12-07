export { Wily } from './client.ts';
export type { ConnectOptions } from './client.ts';
export type { Door } from './common/domain.ts';
export type { WaitOptions } from './common/ports.ts';
export {
  WilyError,
  UsageError,
  AuthRequiredError,
  NetworkError,
  NotFoundError,
  ConflictError,
  DeniedError,
  UnsupportedError,
  UnavailableError,
  LeaseRequiredError,
} from './common/errors.ts';
export type { Health, AuthStatus, DeviceCode, User } from './app/domain.ts';
export {
  proxyDraftSchema,
  proxyChangesSchema,
  proxyProtocolSchema,
  proxyKindSchema,
  sessionControlSchema,
  proxySessionRequestSchema,
  proxySurveyRequestSchema,
  Proxy,
} from './proxies/domain.ts';
export type {
  ProxyDraft,
  ProxyChanges,
  ProxyProtocol,
  ProxyKind,
  ProxyCheck,
  SessionControl,
  ProxySessionRequest,
  ProxySurveyRequest,
} from './proxies/domain.ts';
export {
  profileDraftSchema,
  profileChangesSchema,
  profileFilterSchema,
  networkPolicySchema,
  networkPreparationSchema,
} from './profiles/domain.ts';
export type {
  ProfileDraft,
  NetworkPolicy,
  ProfileChanges,
  ProfileFilter,
  Profile,
  Folder,
  Bookmark,
  Launch,
  DevTools,
  ProfileProxy,
  RunningBrowser,
} from './profiles/domain.ts';

export {
  diagnosticPhaseSchema,
  diagnosticAttemptSchema,
  diagnosticTimingSchema,
  diagnosticLocationSchema,
  diagnosticPartSchema,
  diagnosticSummarySchema,
  diagnosticReportSchema,
} from './proxies/domain.ts';
export type {
  DiagnosticPhase,
  DiagnosticAttempt,
  DiagnosticTiming,
  DiagnosticLocation,
  DiagnosticPart,
  DiagnosticSummary,
  DiagnosticReport,
} from './proxies/domain.ts';
