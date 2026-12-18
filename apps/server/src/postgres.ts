import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import {
  Pool,
  type QueryArrayConfig,
  type QueryResult,
  type QueryResultRow,
} from "pg";
import { sslFor, type TAppConfig } from "./config";

@Injectable()
export class PostgresService implements OnApplicationShutdown {
  private readonly logger = new Logger(PostgresService.name);
  private readonly pool: Pool;
  private closing?: Promise<void>;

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

  onApplicationShutdown(): Promise<void> {
    this.closing ??= this.closePool();
    return this.closing;
  }

  private async closePool(): Promise<void> {
    await this.pool.end();
    this.logger.log("Postgres pool closed");
  }
}
