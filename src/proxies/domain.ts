import { z } from 'zod';
import { httpUrlSchema, nameSchema, portSchema } from '../common/domain.ts';

export const proxyProtocolSchema = z.enum(['http', 'https', 'socks5']);
export const proxyKindSchema = z.enum(['residential', 'mobile', 'datacenter', 'isp', 'unknown']);
export const sessionControlSchema = z.strictObject({
  method: z.enum(['none', 'session_id', 'provider_url']).optional(),
  scope: z.enum(['profile', 'shared', 'unknown']).optional(),
  cooldown_seconds: z.int().min(5).max(3600).optional(),
});
export type SessionControl = z.input<typeof sessionControlSchema>;
export const proxySessionRequestSchema = z.strictObject({
  action: z.enum(['reserve', 'accept', 'cancel', 'rotate', 'rotate-shared']),
  profile_id: z.uuid(),
  operation_id: z.uuid(),
  confirmed: z.boolean().optional(),
});
export type ProxySessionRequest = z.input<typeof proxySessionRequestSchema>;
const fields = {
  session_control: sessionControlSchema.nullable().optional(),
  name: nameSchema,
  protocol: proxyProtocolSchema,
  host: z
    .string()
    .trim()
    .min(1)
    .max(253)
    .regex(/^[^\s/:@]+$/),
  port: portSchema,
  username: z.string().max(1000).nullable().optional(),
  password: z.string().max(1000).nullable().optional(),
  kind: proxyKindSchema.nullable().optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .optional(),
  rotate_url: httpUrlSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
};
export const proxyDraftSchema = z.strictObject(fields);
export const proxySurveyRequestSchema = z
  .strictObject({
    proxy_id: z.uuid().optional(),
    draft: proxyDraftSchema.optional(),
    credential_template: z
      .strictObject({ username: z.string().max(1000), password: z.string().max(1000) })
      .optional(),
    method: z.enum(['fixed', 'session_id', 'provider_url']).default('session_id'),
    sample_count: z.int().min(1).max(10000).default(100),
    concurrency: z.int().min(1).max(32).default(1),
    confirmed: z.boolean().default(false),
    request_id: z.uuid().optional(),
  })
  .refine(
    (r) => (r.proxy_id === undefined) !== (r.draft === undefined),
    'Provide exactly one source',
  )
  .refine(
    (r) => r.method !== 'provider_url' || (r.proxy_id !== undefined && r.confirmed),
    'Provider URL requires a saved proxy and confirmation',
  )
  .refine(
    (r) => r.method !== 'provider_url' || r.concurrency === 1,
    'Provider URL requires concurrency=1',
  );
export type ProxySurveyRequest = z.input<typeof proxySurveyRequestSchema>;
export const proxyChangesSchema = proxyDraftSchema.partial();
export const proxyImportSchema = z.strictObject({
  text: z.string().min(1),
  dry_run: z.boolean().default(true),
});
export type ProxyDraft = z.input<typeof proxyDraftSchema>;
export type ProxyChanges = z.input<typeof proxyChangesSchema>;
export type ProxyProtocol = z.infer<typeof proxyProtocolSchema>;
export type ProxyKind = z.infer<typeof proxyKindSchema>;
export const proxyCheckSchema = z
  .object({
    status: z.string(),
    exit_ip: z.string().nullish(),
    exit_country: z.string().nullish(),
    exit_city: z.string().nullish(),
    latency_ms: z.number().nullish(),
    error_code: z.string().nullish(),
    checked_at: z.string().nullish(),
  })
  .transform((d) => Object.freeze({ ...d, ok: d.status === 'ok' }));
export type ProxyCheck = z.infer<typeof proxyCheckSchema>;

const proxyDataSchema = z.object({
  id: z.string(),
  name: z.string(),
  protocol: proxyProtocolSchema,
  host: z.string(),
  port: portSchema,
  username: z.string().nullish(),
  password: z.string().nullish(),
  kind: proxyKindSchema.default('unknown'),
  country: z.string().nullish(),
  has_rotate_url: z.boolean().default(false),
  session_control: sessionControlSchema.default({}),
  usage_30d_bytes: z.number().int().nonnegative().nullish(),
  notes: z.string().default(''),
  last_check: proxyCheckSchema.nullish(),
  profiles_count: z.int().default(0),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
});
type ProxyData = z.infer<typeof proxyDataSchema>;

/** Credentials are deliberately non-enumerable: inspection and JSON omit them. */
export class Proxy {
  readonly id: string;
  readonly name: string;
  readonly protocol: ProxyProtocol;
  readonly host: string;
  readonly port: number;
  readonly username: string | null | undefined;
  declare readonly password: string | null | undefined;
  readonly kind: ProxyKind;
  readonly country: string | null | undefined;
  readonly has_rotate_url: boolean;
  readonly session_control: SessionControl;
  readonly usage_30d_bytes: number | null | undefined;
  readonly notes: string;
  readonly last_check: ProxyCheck | null | undefined;
  readonly profiles_count: number;
  readonly created_at: string | null | undefined;
  readonly updated_at: string | null | undefined;
  constructor(d: ProxyData) {
    this.id = d.id;
    this.name = d.name;
    this.protocol = d.protocol;
    this.host = d.host;
    this.port = d.port;
    this.username = d.username;
    this.kind = d.kind;
    this.country = d.country;
    this.has_rotate_url = d.has_rotate_url;
    this.session_control = d.session_control;
    this.usage_30d_bytes = d.usage_30d_bytes;
    this.notes = d.notes;
    this.last_check = d.last_check;
    this.profiles_count = d.profiles_count;
    this.created_at = d.created_at;
    this.updated_at = d.updated_at;
    Object.defineProperty(this, 'password', { value: d.password, enumerable: false });
    Object.freeze(this);
  }
  get alive(): boolean | null {
    return this.last_check?.ok ?? null;
  }
  url(options: { withCredentials?: boolean } = {}): string {
    const credentials = options.withCredentials ?? true;
    if (credentials && [this.username, this.password].some((v) => v?.includes('{session}'))) {
      throw new TypeError(
        'proxy has a {session} template: use wily.profiles.proxy(profileId).upstream',
      );
    }
    const auth =
      credentials && this.username
        ? `${encodeURIComponent(this.username)}${this.password ? `:${encodeURIComponent(this.password)}` : ''}@`
        : '';
    return `${this.protocol}://${auth}${this.host}:${this.port}`;
  }
}
export const proxySchema = proxyDataSchema.transform((d) => new Proxy(d));

/** Opt-in parsing: checkLocal/checkDraftLocal continue returning the unmodified envelope. */
export const diagnosticPhaseSchema = z.object({
  phase: z.string(),
  start_offset_us: z.int().nonnegative().nullish(),
  duration_us: z.int().nonnegative().nullable(),
  state: z.enum(['running', 'ok', 'failed', 'unavailable', 'not_applicable', 'skipped']),
  reason_code: z.string().nullable(),
});
export const diagnosticAttemptSchema = z.object({
  attempt_id: z.string(),
  connection_id: z.string(),
  purpose: z.enum(['echo', 'stun']).optional(),
  phases: z.array(diagnosticPhaseSchema),
});
export const diagnosticTimingSchema = z.object({
  schema_version: z.literal(1),
  clock: z.literal('monotonic'),
  vantage: z.literal('local'),
  total_duration_us: z.int().nonnegative().nullable(),
  truncated: z.boolean().default(false),
  attempts: z.array(diagnosticAttemptSchema),
});
/** Exit geography from the same echo response, carried by the report summary. */
export const diagnosticLocationSchema = z.object({
  exit_ip: z.string().nullish(),
  exit_country: z.string().nullish(),
  exit_city: z.string().nullish(),
});
export const diagnosticPartSchema = z.object({
  status: z.string(),
  exit_ip: z.string().nullish(),
  latency_ms: z.int().nonnegative().nullish(),
  error_code: z.string().nullish(),
});
export const diagnosticSummarySchema = diagnosticLocationSchema.extend({
  origin: z.string().nullish(),
  status: z.string().nullish(),
  echo: diagnosticPartSchema.nullish(),
  stun: z.record(z.string(), z.unknown()).nullish(),
  complete: z.boolean().nullish(),
});
export const diagnosticReportSchema = z.object({
  check_id: z.string(),
  schema_version: z.int().optional(),
  timezone: z.string().optional(),
  started_at_utc: z.string().optional(),
  finished_at_utc: z.string().optional(),
  proxy: z.record(z.string(), z.unknown()).optional(),
  summary: diagnosticSummarySchema.optional(),
  truncated: z.boolean().optional(),
  events: z.array(z.record(z.string(), z.unknown())).default([]),
  timing: diagnosticTimingSchema.nullish(),
});
export type DiagnosticPhase = z.infer<typeof diagnosticPhaseSchema>;
export type DiagnosticAttempt = z.infer<typeof diagnosticAttemptSchema>;
export type DiagnosticTiming = z.infer<typeof diagnosticTimingSchema>;
export type DiagnosticLocation = z.infer<typeof diagnosticLocationSchema>;
export type DiagnosticPart = z.infer<typeof diagnosticPartSchema>;
export type DiagnosticSummary = z.infer<typeof diagnosticSummarySchema>;
export type DiagnosticReport = z.infer<typeof diagnosticReportSchema>;
