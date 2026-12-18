import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { Pool } from "pg";
import { sslFor, type TAppConfig } from "./config";

@Injectable()
export class PostgresService implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresService.name);
  readonly pool: Pool;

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

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
