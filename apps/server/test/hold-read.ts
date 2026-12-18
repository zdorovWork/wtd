import { Client } from "pg";
import { sslFor } from "../src/config";

export const holdRead = async (
  databaseUrl: string,
  table: "games_questions" | "categories",
) => {
  const client = new Client({
    connectionString: databaseUrl,
    ssl: sslFor(databaseUrl),
    connectionTimeoutMillis: 2000,
    statement_timeout: 2000,
  });
  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
  } catch (error) {
    await client.end();
    throw error;
  }

  return {
    async waitForReader() {
      const deadline = Date.now() + 2000;
      do {
        const { rowCount } = await client.query(
          `SELECT 1 FROM pg_locks
           WHERE relation = $1::regclass AND mode = 'AccessShareLock'
             AND NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`,
          [table],
        );
        if (rowCount) return;
      } while (Date.now() < deadline);
      throw new Error(`No read blocked on ${table}`);
    },
    // Disconnecting rolls back the transaction even if the test failed.
    release: () => client.end(),
  };
};
