import { fileURLToPath } from "node:url";

import { z } from "zod";

const DEV_ORIGINS = "http://localhost:5173,http://localhost:3000";

const count = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const origin = z
  .string()
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, {
    message: "Must be an origin such as https://example.com, without a path.",
  });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  ALLOWED_ORIGINS: z.string().optional(),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  PGLITE_DATA_DIR: z.string().optional(),
  SESSION_TTL_DAYS: count(30),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  /** Set behind a reverse proxy, so rate limits see the real client address. */
  TRUST_PROXY: z.stringbool().default(false),
  RATE_LIMIT_HTTP_PER_MINUTE: count(300),
  RATE_LIMIT_AUTH_PER_MINUTE: count(10),
  RATE_LIMIT_AUTH_IP_PER_MINUTE: count(60),
  RATE_LIMIT_SOCKET_PER_10S: count(50),
  RATE_LIMIT_CHAT_PER_10S: count(8),
  RATE_LIMIT_CONNECT_PER_MINUTE: count(60),
  RATE_LIMIT_SUBSCRIBE_PER_10S: count(20),
  MAX_SOCKETS_PER_PLAYER: count(5),
  MAX_SOCKETS_PER_IP: count(40),
  /** A connection that falls further behind than this is dropped. */
  SOCKET_MAX_BUFFER_BYTES: count(1024 * 1024),
  DB_CONNECT_TIMEOUT_MS: count(5_000),
  DB_QUERY_TIMEOUT_MS: count(10_000),
  DB_STATEMENT_TIMEOUT_MS: count(8_000),
  DB_LOCK_TIMEOUT_MS: count(5_000),
  SHUTDOWN_TIMEOUT_MS: count(15_000),
});

export interface Config {
  production: boolean;
  host: string;
  port: number;
  allowedOrigins: readonly string[];
  secureCookies: boolean;
  databaseTimeouts: {
    connectMs: number;
    queryMs: number;
    statementMs: number;
    lockMs: number;
  };
  shutdownTimeoutMs: number;
  maxSocketsPerPlayer: number;
  maxSocketsPerIp: number;
  maxSocketBufferBytes: number;
  databaseUrl: string | undefined;
  pgliteDataDir: string;
  sessionTtlMs: number;
  logLevel: string;
  trustProxy: boolean;
  limits: {
    httpPerMinute: number;
    authPerMinute: number;
    authPerIpPerMinute: number;
    socketPer10s: number;
    chatPer10s: number;
    connectPerMinute: number;
    subscribePer10s: number;
  };
}

/** Throws with the names of the bad variables, never their values. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  // An empty line in an .env file means "not set".
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const parsed = envSchema.safeParse(set);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid configuration. ${issues.join("; ")}`);
  }
  const value = parsed.data;
  const production = value.NODE_ENV === "production";
  if (production && !value.DATABASE_URL) {
    throw new Error("Invalid configuration. DATABASE_URL is required in production.");
  }
  if (production && !value.ALLOWED_ORIGINS) {
    throw new Error("Invalid configuration. ALLOWED_ORIGINS is required in production.");
  }
  const origins = z
    .array(origin)
    .min(1)
    .safeParse((value.ALLOWED_ORIGINS ?? DEV_ORIGINS).split(",").map((item) => item.trim()));
  if (!origins.success) {
    throw new Error("Invalid configuration. ALLOWED_ORIGINS must be a list of origins.");
  }
  const urls = origins.data.map((item) => new URL(item));
  const local = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (production && urls.some((url) => url.protocol !== "https:" && !local(url))) {
    throw new Error("Invalid configuration. ALLOWED_ORIGINS must use https in production.");
  }
  return {
    production,
    secureCookies: urls.some((url) => url.protocol === "https:"),
    databaseTimeouts: {
      connectMs: value.DB_CONNECT_TIMEOUT_MS,
      queryMs: value.DB_QUERY_TIMEOUT_MS,
      statementMs: value.DB_STATEMENT_TIMEOUT_MS,
      lockMs: value.DB_LOCK_TIMEOUT_MS,
    },
    shutdownTimeoutMs: value.SHUTDOWN_TIMEOUT_MS,
    maxSocketsPerPlayer: value.MAX_SOCKETS_PER_PLAYER,
    maxSocketsPerIp: value.MAX_SOCKETS_PER_IP,
    maxSocketBufferBytes: value.SOCKET_MAX_BUFFER_BYTES,
    host: value.HOST,
    port: value.PORT,
    allowedOrigins: origins.data,
    databaseUrl: value.DATABASE_URL,
    pgliteDataDir:
      value.PGLITE_DATA_DIR ?? fileURLToPath(new URL("../.data/pglite", import.meta.url)),
    sessionTtlMs: value.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    logLevel: value.LOG_LEVEL,
    trustProxy: value.TRUST_PROXY,
    limits: {
      httpPerMinute: value.RATE_LIMIT_HTTP_PER_MINUTE,
      authPerMinute: value.RATE_LIMIT_AUTH_PER_MINUTE,
      authPerIpPerMinute: value.RATE_LIMIT_AUTH_IP_PER_MINUTE,
      socketPer10s: value.RATE_LIMIT_SOCKET_PER_10S,
      chatPer10s: value.RATE_LIMIT_CHAT_PER_10S,
      connectPerMinute: value.RATE_LIMIT_CONNECT_PER_MINUTE,
      subscribePer10s: value.RATE_LIMIT_SUBSCRIBE_PER_10S,
    },
  };
}
