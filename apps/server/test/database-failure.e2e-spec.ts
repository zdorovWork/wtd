import { Logger } from "@nestjs/common";
import request from "supertest";
import { loadConfig } from "../src/config";
import { createApp } from "../src/create-app";
import { migrate } from "../src/migrate";
import { seed } from "../src/seed";
import { captureLogs } from "./capture-logs";
import { holdRead } from "./hold-read";

const { databaseUrl } = loadConfig();

beforeAll(async () => {
  await migrate(databaseUrl);
  await seed(databaseUrl);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const start = async (settings: NodeJS.ProcessEnv) => {
  jest.replaceProperty(process, "env", { ...process.env, ...settings });
  const app = await createApp();
  await app.init();
  return app;
};

const unavailable = { statusCode: 503, message: "Service unavailable" };

it("times out waiting for the only client and recovers after the held read", async () => {
  const app = await start({
    PG_POOL_MAX: "1",
    PG_CONNECTION_TIMEOUT_MS: "300",
    PG_STATEMENT_TIMEOUT_MS: "4000",
  });
  const categories = () => request(app.getHttpServer()).get("/api/categories");
  const warn = jest.spyOn(Logger.prototype, "warn");
  try {
    const lock = await holdRead(databaseUrl, "categories");
    const held = categories().then((response) => response);
    try {
      await lock.waitForReader();
      await categories().expect(503, unavailable);
      expect(warn).toHaveBeenCalledWith({
        message: "Postgres acquisition timeout",
        totalCount: 1,
        idleCount: 0,
        waitingCount: 0,
      });
    } finally {
      await lock.release();
      expect((await held).status).toBe(200);
    }
    await categories().expect(200);
  } finally {
    await app.close();
  }
});

it("cancels a blocked statement even when DATABASE_URL disables the timeout", async () => {
  const url = new URL(databaseUrl);
  url.searchParams.set("statement_timeout", "0");
  const app = await start({
    DATABASE_URL: url.toString(),
    PG_STATEMENT_TIMEOUT_MS: "500",
  });
  const categories = () => request(app.getHttpServer()).get("/api/categories");
  const warn = jest.spyOn(Logger.prototype, "warn");
  try {
    const lock = await holdRead(databaseUrl, "categories");
    try {
      const read = categories()
        .timeout(3000)
        .then((response) => response);
      await lock.waitForReader();
      const response = await read;
      expect(response.status).toBe(503);
      expect(response.body).toEqual(unavailable);
      expect(warn).toHaveBeenCalledWith("Postgres statement timeout");
    } finally {
      await lock.release();
    }
    await categories().expect(200);
  } finally {
    await app.close();
  }
});

it("keeps a missing SQL relation at 500 without logging driver details", async () => {
  const url = new URL(databaseUrl);
  url.searchParams.set("options", "-c search_path=pg_catalog");
  jest.replaceProperty(process, "env", {
    ...process.env,
    DATABASE_URL: url.toString(),
  });
  const { lines, records, output } = captureLogs();
  const app = await createApp(output);
  await app.init();
  try {
    const response = await request(app.getHttpServer())
      .get("/api/categories")
      .expect(500, { statusCode: 500, message: "Internal server error" });
    const logs = records(response.headers["x-request-id"]);
    expect(logs).toEqual([
      expect.objectContaining({
        errorType: "UnexpectedDatabaseError",
        errorMessage: "Unexpected Postgres query failure",
        stack: expect.stringContaining("postgres.ts:"),
      }),
      expect.objectContaining({
        event: "http.request.completed",
        statusCode: 500,
      }),
    ]);
    expect(lines.join("")).not.toMatch(/pg_catalog|does not exist|42P01/);
  } finally {
    await app.close();
  }
});
