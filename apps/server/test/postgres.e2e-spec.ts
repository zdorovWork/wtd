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
  jest.replaceProperty(process, "env", {
    ...process.env,
    PG_POOL_MAX: "1",
    SENTRY_DSN: "https://public@example.invalid/1",
  });
  const control = new Client({
    connectionString: databaseUrl,
    ssl: sslFor(databaseUrl),
  });
  let received!: (line: string) => void;
  const logged = new Promise<string>((resolve) => {
    received = resolve;
  });
  const envelopes: unknown[] = [];
  const app = await createApp(
    {
      stdout: { write: () => {} },
      stderr: { write: received },
    },
    () => ({
      send: async (envelope) => {
        envelopes.push(envelope);
        return { statusCode: 200 };
      },
      flush: async () => true,
    }),
  );
  const postgres = app.get(PostgresService);

  try {
    await app.init();
    await control.connect();
    await request(app.getHttpServer()).get("/api/categories").expect(200);
    const { rows } = await postgres.query<{ pid: number }>(
      "SELECT pg_backend_pid() AS pid",
    );

    await control.query("SELECT pg_terminate_backend($1)", [rows[0].pid]);
    const record = JSON.parse(await logged);
    expect(record.eventId).toMatch(/^[0-9a-f]{32}$/);
    expect(envelopes).toHaveLength(1);
    expect(JSON.stringify(envelopes)).toContain(record.eventId);
    expect(JSON.stringify(envelopes)).not.toContain("requestId");
    expect(record.msg).toBe("Idle Postgres connection lost");
    expect(record).not.toHaveProperty("requestId");
    await request(app.getHttpServer()).get("/api/categories").expect(200);
  } finally {
    await Promise.all([control.end(), app.close()]);
  }
});
