import { z } from "zod";

import { ERRORS, type ErrorCode } from "./errors.js";

export const idSchema = z.string().min(1).max(64);
export type Id = z.infer<typeof idSchema>;

/** Base64url of 32 random bytes. */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

// Control and bidirectional override characters have no place in names or chat.
// eslint-disable-next-line no-control-regex
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

export const plainText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !UNSAFE_TEXT.test(text), "Control characters are not allowed.");

export const errorCodeSchema = z.enum(Object.keys(ERRORS) as [ErrorCode, ...ErrorCode[]]);

export const errorSchema = z.object({
  code: errorCodeSchema,
  message: z.string(),
  /** The game engine's own code when an action is rejected. */
  reason: z.string().optional(),
});
export type ProtocolError = z.infer<typeof errorSchema>;

export const errorResponseSchema = z.object({ error: errorSchema });
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
