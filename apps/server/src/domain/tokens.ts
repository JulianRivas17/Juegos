import { createHash, randomBytes, randomUUID } from "node:crypto";

export const newId = (): string => randomUUID();

/** 256 random bits, 43 base64url characters. */
export const newToken = (): string => randomBytes(32).toString("base64url");

/** Tokens are random, so a plain hash is enough to make a stolen table useless. */
export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export const newSeed = (): string => randomBytes(32).toString("hex");
