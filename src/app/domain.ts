import { z } from 'zod';
import { jsonObjectSchema } from '../common/domain.ts';

export const healthSchema = z
  .object({ app: z.string(), version: z.string(), pid: z.int() })
  .readonly();
export const authStatusSchema = z
  .object({
    signed_in: z.boolean(),
    source: z.string().nullish(),
    expires_at: z.number().nullish(),
    device_login: jsonObjectSchema.nullish(),
  })
  .readonly();
export const userSchema = z
  .object({ sub: z.string().default(''), email: z.string().nullish(), name: z.string().nullish() })
  .readonly();
export const deviceCodeSchema = z
  .object({
    user_code: z.string(),
    verification_uri: z.string(),
    verification_uri_complete: z.string().default(''),
    expires_in: z.int().default(600),
    interval: z.int().default(5),
  })
  .readonly();
export type Health = z.infer<typeof healthSchema>;
export type AuthStatus = z.infer<typeof authStatusSchema>;
export type User = z.infer<typeof userSchema>;
export type DeviceCode = z.infer<typeof deviceCodeSchema>;
