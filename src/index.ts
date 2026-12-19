export { Wily } from './client.ts';
export { RemoteBrowsers } from './remote-browsers-client.ts';
export type { RemoteBrowsersOptions } from './remote-browsers-client.ts';
export type { CreateOptions, CloseOptions } from './remote-browsers/application.ts';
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
  LimitError,
} from './common/errors.ts';
export type { ServerErrorOptions } from './common/errors.ts';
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

export {
  RemoteBrowser,
  Connection,
  browserRequestSchema,
  browserStatusSchema,
  endReasonSchema,
} from './remote-browsers/domain.ts';
export type {
  BrowserRequest,
  BrowserStatus,
  BrowserListStatus,
  EndReason,
  BrowserPage,
  Navigation,
  BrowsersUsage,
} from './remote-browsers/domain.ts';
