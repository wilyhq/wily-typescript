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
  Proxy,
} from './proxies/domain.ts';
export type {
  ProxyDraft,
  ProxyChanges,
  ProxyProtocol,
  ProxyKind,
  ProxyCheck,
} from './proxies/domain.ts';
export {
  profileDraftSchema,
  profileChangesSchema,
  profileFilterSchema,
} from './profiles/domain.ts';
export type {
  ProfileDraft,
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
