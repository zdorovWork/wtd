import { Pool } from "pg";
import { loadConfig } from "./config";
import { PostgresService } from "./postgres";

it("closes the pool once when shutdown callers overlap", async () => {
  const end = jest.spyOn(Pool.prototype, "end");
  try {
    const postgres = new PostgresService(loadConfig());
    await Promise.all([
      postgres.onApplicationShutdown(),
      postgres.onApplicationShutdown(),
    ]);
    expect(end).toHaveBeenCalledTimes(1);
  } finally {
    end.mockRestore();
  }
});
