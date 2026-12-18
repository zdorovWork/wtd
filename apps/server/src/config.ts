export type TAppConfig = {
  databaseUrl: string;
  poolMax: number;
  idleTimeoutMs: number;
  connectionTimeoutMs: number;
  statementTimeoutMs: number;
  shutdownTimeoutMs: number;
};

export const APP_CONFIG = "APP_CONFIG";

const readSetting = (name: string, fallback: number): number => {
  const value = process.env[name];
  if (value === undefined) return fallback;

  // Keep settings within the signed 32-bit range used by Node timers and Postgres.
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < 1 || number > 2147483647) {
    throw new Error(`${name} must be an integer between 1 and 2147483647`);
  }
  return number;
};

export const loadConfig = (): TAppConfig => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is missing");
  }

  return {
    databaseUrl,
    poolMax: readSetting("PG_POOL_MAX", 10),
    idleTimeoutMs: readSetting("PG_IDLE_TIMEOUT_MS", 30000),
    connectionTimeoutMs: readSetting("PG_CONNECTION_TIMEOUT_MS", 3000),
    statementTimeoutMs: readSetting("PG_STATEMENT_TIMEOUT_MS", 5000),
    shutdownTimeoutMs: readSetting("SHUTDOWN_TIMEOUT_MS", 20000),
  };
};

export const sslFor = (
  databaseUrl: string,
): false | { rejectUnauthorized: boolean } => {
  const isLocal =
    databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");
  if (isLocal) return false;

  return { rejectUnauthorized: false };
};
