import { AsyncLocalStorage } from "node:async_hooks";
import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import {
  Pool,
  type QueryArrayConfig,
  type QueryResult,
  type QueryResultRow,
} from "pg";
import { sslFor, type TAppConfig } from "./config";
import {
  classifyDatabaseError,
  DatabaseUnavailableError,
  UnexpectedDatabaseError,
} from "./database-error";
import { idleConnectionLost } from "./observability/app-logger";

@Injectable()
export class PostgresService implements OnApplicationShutdown {
  private readonly logger = new Logger(PostgresService.name);
  private readonly pool: Pool;
  private closing?: Promise<void>;

  constructor(config: TAppConfig) {
    // pg gives URL parameters precedence over explicit pool options.
    const url = URL.parse(config.databaseUrl);
    let connectionString = config.databaseUrl;
    if (url?.searchParams.has("statement_timeout")) {
      url.searchParams.delete("statement_timeout");
      connectionString = url.href;
    }
    this.pool = new Pool({
      connectionString,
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
    // A pooled socket can outlive the request that opened it. Bind to startup context.
    this.pool.on(
      "error",
      AsyncLocalStorage.bind((error: Error) => {
        this.logger.error(idleConnectionLost, error);
      }),
    );
  }

  async query<TRow extends QueryResultRow>(
    sql: string | QueryArrayConfig,
    values?: unknown[],
  ): Promise<QueryResult<TRow>> {
    try {
      return await this.pool.query<TRow>(sql, values);
    } catch (error) {
      const failure = classifyDatabaseError(error);
      if (failure === "unexpected") {
        throw new UnexpectedDatabaseError();
      }
      if (failure === "acquisition") {
        const { totalCount, idleCount, waitingCount } = this.pool;
        this.logger.warn({
          message: "Postgres acquisition timeout",
          totalCount,
          idleCount,
          waitingCount,
        });
      }
      if (failure === "statement")
        this.logger.warn("Postgres statement timeout");
      throw new DatabaseUnavailableError();
    }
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
