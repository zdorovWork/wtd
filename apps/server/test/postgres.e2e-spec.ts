import { Logger } from "@nestjs/common";
import { Client } from "pg";
import request from "supertest";
import { loadConfig, sslFor } from "../src/config";
import { createApp } from "../src/create-app";
import { migrate } from "../src/migrate";
import { PostgresService } from "../src/postgres";
import { seed } from "../src/seed";

afterEach(() => {
  jest.restoreAllMocks();
});

it("logs idle connection loss safely and serves the next categories request", async () => {
  const { databaseUrl } = loadConfig();
  await migrate(databaseUrl);
  await seed(databaseUrl);
  jest.replaceProperty(process, "env", { ...process.env, PG_POOL_MAX: "1" });
  const control = new Client({
    connectionString: databaseUrl,
    ssl: sslFor(databaseUrl),
  });
  const app = await createApp();
  const postgres = app.get(PostgresService);
  const error = jest.spyOn(Logger.prototype, "error");
  try {
    await app.init();
    await control.connect();
    const { rows } = await postgres.query<{ pid: number }>(
      "SELECT pg_backend_pid() AS pid",
    );
    const logged = new Promise<void>((resolve, reject) => {
      AbortSignal.timeout(2000).addEventListener("abort", () =>
        reject(new Error("Missing idle connection diagnostic")),
      );
      error.mockImplementation(() => resolve());
    });
    await Promise.all([
      control.query("SELECT pg_terminate_backend($1)", [rows[0].pid]),
      logged,
    ]);

    expect(error.mock.calls).toEqual([["Idle Postgres connection lost"]]);
    await request(app.getHttpServer()).get("/api/categories").expect(200);
  } finally {
    await Promise.all([control.end(), app.close()]);
  }
});
