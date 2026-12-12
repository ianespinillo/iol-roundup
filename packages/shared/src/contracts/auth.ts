import { z } from 'zod';
import { USER_ROLES, USER_STATUSES } from '../enums.js';
import { idSchema, timestampSchema } from './common.js';

export const dniSchema = z.string().regex(/^\d{7,8}$/, 'DNI must be 7 or 8 digits');
const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const nameSchema = z.string().trim().min(1).max(80);

/** `POST /auth/register` */
export const registerRequestSchema = z.object({
  dni: dniSchema,
  firstName: nameSchema,
  lastName: nameSchema,
  birthDate: z.iso.date(),
  email: emailSchema,
  password: z.string().min(8).max(128),
});
export type RegisterRequest = z.input<typeof registerRequestSchema>;

/** `POST /auth/login` */
export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.input<typeof loginRequestSchema>;

export const userProfileSchema = z.object({
  id: idSchema,
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  birthDate: z.string(),
  /** Only the last three digits are visible. */
  dniMasked: z.string(),
  status: z.enum(USER_STATUSES),
  role: z.enum(USER_ROLES),
  createdAt: timestampSchema,
});
export type UserProfile = z.output<typeof userProfileSchema>;

/** Response of both `/auth/register` and `/auth/login`. */
export const authResponseSchema = z.object({
  token: z.string(),
  user: userProfileSchema,
});
export type AuthResponse = z.output<typeof authResponseSchema>;
