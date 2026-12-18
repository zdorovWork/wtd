import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import {
  Pool,
  type QueryArrayConfig,
  type QueryResult,
  type QueryResultRow,
} from "pg";
import { sslFor, type TAppConfig } from "./config";

@Injectable()
export class PostgresService implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresService.name);
  private readonly pool: Pool;

  constructor(config: TAppConfig) {
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      ssl: sslFor(config.databaseUrl),
      max: config.poolMax,
      idleTimeoutMillis: config.idleTimeoutMs,
      connectionTimeoutMillis: config.connectionTimeoutMs,
      statement_timeout: config.statementTimeoutMs,
    });
    this.logger.log({
      message: "Postgres pool configured",
      poolMax: config.poolMax,
      idleTimeoutMs: config.idleTimeoutMs,
      connectionTimeoutMs: config.connectionTimeoutMs,
      statementTimeoutMs: config.statementTimeoutMs,
      shutdownTimeoutMs: config.shutdownTimeoutMs,
    });
    this.pool.on("error", () => {
      this.logger.error("Idle Postgres connection lost");
    });
  }

  query<TRow extends QueryResultRow>(
    sql: string | QueryArrayConfig,
    values?: unknown[],
  ): Promise<QueryResult<TRow>> {
    return this.pool.query<TRow>(sql, values);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
