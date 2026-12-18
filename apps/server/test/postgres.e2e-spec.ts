import { Logger } from "@nestjs/common";
import { Client } from "pg";
import { loadConfig, sslFor } from "../src/config";
import { createApp } from "../src/create-app";
import { PostgresService } from "../src/postgres";

it("logs idle connection loss safely and serves the next query", async () => {
  const { databaseUrl } = loadConfig();
  const control = new Client({
    connectionString: databaseUrl,
    ssl: sslFor(databaseUrl),
  });
  const app = await createApp();
  const postgres = app.get(PostgresService);
  const error = jest.spyOn(Logger.prototype, "error");
  try {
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
    const result = await postgres.query<{ value: number }>("SELECT 1 AS value");
    expect(result.rows).toEqual([{ value: 1 }]);
  } finally {
    error.mockRestore();
    await Promise.all([control.end(), app.close()]);
  }
});
