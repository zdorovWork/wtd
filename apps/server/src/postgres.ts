import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { Pool } from "pg";
import { type AppConfig, sslFor } from "./config";

@Injectable()
export class PostgresService implements OnApplicationShutdown {
  readonly pool: Pool;
  private readonly logger = new Logger(PostgresService.name);
  private closing?: Promise<void>;

  constructor(config: AppConfig) {
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      ssl: sslFor(config.databaseUrl),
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
