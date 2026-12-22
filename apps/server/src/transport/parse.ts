import type { z } from "zod";

import { AppError } from "../domain/errors.js";

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError("INVALID_REQUEST");
  return result.data;
}
