import { z } from 'zod';

export const nameSchema = z.string().trim().min(1).max(200);
export const portSchema = z.int().min(1).max(65535);
export const httpUrlSchema = z.url({ protocol: /^https?$/ });
export const jsonObjectSchema = z.record(z.string(), z.unknown());
export const waitOptionsSchema = z.object({
  timeoutMs: z.int().positive().max(2_147_483_647).optional(),
  intervalMs: z.int().positive().max(2_147_483_647).optional(),
});

export const doorSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('unix_socket'), address: z.string().min(1) }),
  z.object({ kind: z.literal('named_pipe'), address: z.string().min(1) }),
  z.object({
    kind: z.literal('tcp'),
    address: z.string().regex(/^127\.0\.0\.1:\d+$/),
    token: z.string().min(1),
  }),
]);
export type Door = z.infer<typeof doorSchema>;

export const discoverySchema = z.object({
  pid: z.int().default(0),
  app: z.string().default('wily'),
  socket: z.string().nullish(),
  port: portSchema.nullish(),
  token: z.string().nullish(),
});
