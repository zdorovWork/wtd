import { loadConfig } from "./config";

describe("loadConfig", () => {
  const databaseUrl = "postgres://wtd:wtd@localhost:5432/wtd";

  beforeEach(() => {
    jest.replaceProperty(process, "env", { DATABASE_URL: databaseUrl });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("throws a clear error when DATABASE_URL is missing", () => {
    delete process.env.DATABASE_URL;

    expect(() => loadConfig()).toThrow("DATABASE_URL is missing");
  });

  it("preserves the database URL and defaults missing settings", () => {
    expect(loadConfig()).toEqual({
      databaseUrl,
      poolMax: 10,
      idleTimeoutMs: 30000,
      connectionTimeoutMs: 3000,
      statementTimeoutMs: 5000,
      shutdownTimeoutMs: 20000,
    });
  });

  it("reads independent pool and shutdown overrides", () => {
    Object.assign(process.env, {
      PG_POOL_MAX: "2",
      PG_IDLE_TIMEOUT_MS: "400",
      PG_CONNECTION_TIMEOUT_MS: "100",
      PG_STATEMENT_TIMEOUT_MS: "250",
      SHUTDOWN_TIMEOUT_MS: "900",
    });

    expect(loadConfig()).toEqual({
      databaseUrl,
      poolMax: 2,
      idleTimeoutMs: 400,
      connectionTimeoutMs: 100,
      statementTimeoutMs: 250,
      shutdownTimeoutMs: 900,
    });
  });

  it.each([
    ["PG_POOL_MAX", ""],
    ["PG_IDLE_TIMEOUT_MS", "not-a-number"],
    ["PG_CONNECTION_TIMEOUT_MS", "1.5"],
    ["PG_STATEMENT_TIMEOUT_MS", "0"],
    ["SHUTDOWN_TIMEOUT_MS", "-1"],
    ["PG_POOL_MAX", "1e2"],
    ["PG_CONNECTION_TIMEOUT_MS", " 5"],
    ["SHUTDOWN_TIMEOUT_MS", "2147483648"],
  ])("rejects %s=%j without logging the value", (name, value) => {
    process.env[name] = value;

    expect(() => loadConfig()).toThrow(
      new Error(`${name} must be an integer between 1 and 2147483647`),
    );
  });
});
