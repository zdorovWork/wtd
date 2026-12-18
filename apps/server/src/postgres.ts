import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { Pool } from "pg";
import { sslFor, type TAppConfig } from "./config";

@Injectable()
export class PostgresService implements OnApplicationShutdown {
  readonly pool: Pool;
  private readonly logger = new Logger(PostgresService.name);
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
