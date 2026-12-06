import { z } from 'zod';
import { httpUrlSchema, nameSchema, portSchema } from '../common/domain.ts';

// Source: wily-python profile_context/domains/constants/profile.py, matching the app's launch policy.
const forbiddenArgs = [
  '--remote-debugging-',
  '--remote-allow-origins',
  '--user-data-dir',
  '--profile-directory',
  '--load-extension',
  '--disable-extensions-except',
  '--disable-web-security',
  '--proxy-',
  '--no-proxy-server',
  '--host-resolver-rules',
  '--host-rules',
  '--no-sandbox',
  '--enable-automation',
  '--headless',
  '--user-agent',
  '--lang',
  '--accept-lang',
  '--force-webrtc-ip-handling-policy',
  '--webrtc-ip-handling-policy',
  '--disable-site-isolation-trials',
  '--ignore-certificate-errors',
];
const switchSchema = z
  .string()
  .max(200)
  .regex(/^--[A-Za-z0-9][A-Za-z0-9-]*(=.*)?$/)
  .refine((arg) => {
    const name = arg.split('=')[0]?.toLowerCase() ?? '';
    return !forbiddenArgs.some((f) => (f.endsWith('-') ? name.startsWith(f) : name === f));
  }, 'switch is set by Wily or opens the browser to others');
const tagSchema = z.string().trim().min(1).max(50);
const bookmarkSchema = z.object({
  url: z.string(),
  title: z.string().default(''),
  folder: z.string().nullish(),
});
export type Bookmark = z.input<typeof bookmarkSchema>;
export const networkPolicySchema = z.strictObject({
  os_matching: z.enum(['match_required', 'rotate_for_match', 'warn', 'skip']).optional(),
  recovery: z.enum(['ask', 'new_session', 'keep']).optional(),
  max_candidates: z.int().min(1).max(50).optional(),
  deadline_seconds: z.int().min(10).max(300).optional(),
});
export type NetworkPolicy = z.input<typeof networkPolicySchema>;
export const networkPreparationSchema = z.strictObject({
  confirmed: z.boolean().optional(),
  force: z.boolean().optional(),
});
const fields = {
  network_policy: networkPolicySchema.nullable().optional(),
  name: nameSchema.nullable().optional(),
  folder_id: z.uuid().nullable().optional(),
  tags: z.array(tagSchema).nullable().optional(),
  notes: z.string().nullable().optional(),
  os: z.enum(['macos', 'windows11', 'windows10', 'linux']).nullable().optional(),
  core: z.string().nullable().optional(),
  local: z.boolean().optional(),
  proxy_id: z.uuid().nullable().optional(),
  geo_from_proxy: z.boolean().nullable().optional(),
  timezone: z
    .string()
    .regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/)
    .nullable()
    .optional(),
  locale: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
    .nullable()
    .optional(),
  languages: z
    .array(z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/))
    .min(1)
    .max(10)
    .nullable()
    .optional(),
  webrtc: z.enum(['proxy', 'off', 'real']).nullable().optional(),
  start_url: httpUrlSchema.nullable().optional(),
  bookmarks: z.array(bookmarkSchema).max(500).nullable().optional(),
  launch_args: z.array(switchSchema).max(50).nullable().optional(),
};
export const profileDraftSchema = z.strictObject(fields);
export const profileChangesSchema = profileDraftSchema.extend({
  pinned: z.boolean().nullable().optional(),
});
export const profileFilterSchema = z.strictObject({
  q: z.string().optional(),
  folder_id: z.uuid().optional(),
  tag: tagSchema.optional(),
  proxy_id: z.uuid().optional(),
  trash: z.boolean().optional(),
});
export type ProfileDraft = z.input<typeof profileDraftSchema>;
export type ProfileChanges = z.input<typeof profileChangesSchema>;
export type ProfileFilter = z.input<typeof profileFilterSchema>;
export const folderSchema = z.object({ id: z.string(), name: z.string() }).readonly();
export type Folder = z.infer<typeof folderSchema>;
export const profileSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    folder: folderSchema.nullish(),
    tags: z.array(z.string()).default([]),
    notes: z.string().default(''),
    os: z.string().default(''),
    core: z.string().default(''),
    local: z.boolean().default(false),
    proxy: z
      .object({
        id: z.string(),
        name: z.string(),
        protocol: z.string().nullish(),
        country: z.string().nullish(),
      })
      .nullish(),
    geo_from_proxy: z.boolean().default(true),
    network_policy: networkPolicySchema.default({}),
    timezone: z.string().nullish(),
    locale: z.string().nullish(),
    languages: z.array(z.string()).nullish(),
    webrtc: z.string().default('proxy'),
    start_url: z.string().nullish(),
    bookmarks: z.array(bookmarkSchema).default([]),
    launch_args: z.array(z.string()).default([]),
    state: z.string().default('stopped'),
    pinned: z.boolean().default(false),
    version: z.int().default(0),
    created_at: z.string().nullish(),
    updated_at: z.string().nullish(),
    deleted_at: z.string().nullish(),
    etag: z.string().nullish(),
  })
  .transform((d) =>
    Object.freeze({
      ...d,
      running: d.state === 'running',
      trashed: d.deleted_at !== null && d.deleted_at !== undefined,
    }),
  );
export type Profile = z.infer<typeof profileSchema>;
export const launchSchema = z
  .object({
    profile_id: z.string(),
    core: z.string(),
    pid: z.int(),
    executable: z.string(),
    user_data_dir: z.string(),
    session_id: z.string().nullish(),
    proxy_server: z.string().nullish(),
    warnings: z.array(z.string()).default([]),
  })
  .readonly();
export type Launch = z.infer<typeof launchSchema>;
export const devToolsSchema = z
  .object({
    port: portSchema,
    browser_path: z.string().regex(/^\/devtools\/browser\/[A-Za-z0-9-]+$/),
  })
  .transform((d) =>
    Object.freeze({
      ...d,
      httpUrl: `http://127.0.0.1:${d.port}`,
      wsUrl: `ws://127.0.0.1:${d.port}${d.browser_path}`,
    }),
  );
export type DevTools = z.infer<typeof devToolsSchema>;
export interface RunningBrowser {
  readonly profile_id: string;
  readonly pid: number | null;
  readonly user_data_dir: string;
  readonly devtools: DevTools;
  readonly proxy_server: string | null;
}
const profileProxyDataSchema = z.object({
  profile_id: z.string(),
  running: z.boolean(),
  proxy_id: z.string(),
  name: z.string(),
  proxy_server: z.string().nullable().default(null),
  upstream: z.string(),
});
export const profileProxySchema = profileProxyDataSchema.transform((d) => {
  Object.defineProperty(d, 'upstream', { value: d.upstream, enumerable: false });
  return Object.freeze(d);
});
export type ProfileProxy = z.infer<typeof profileProxySchema>;
