import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { APP_CONFIG, type TAppConfig } from "./config";
import { PostgresService } from "./postgres";

@Injectable()
export class ShutdownService
  implements BeforeApplicationShutdown, OnApplicationShutdown
{
  private deadline?: NodeJS.Timeout;
  private readonly logger = new Logger(ShutdownService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: TAppConfig,
    @Inject(PostgresService) private readonly postgres: PostgresService,
  ) {}

  beforeApplicationShutdown(signal?: string): void {
    if (this.deadline) return;
    if (signal === "SIGTERM" || signal === "SIGINT") {
      this.logger.log(`Shutdown started (${signal})`);
    }
    const { shutdownTimeoutMs } = this.config;
    this.deadline = setTimeout(() => {
      this.logger.error(`Shutdown timed out after ${shutdownTimeoutMs} ms`);
      process.exit(1);
    }, shutdownTimeoutMs);
  }

  async onApplicationShutdown(): Promise<void> {
    // Nest runs provider hooks concurrently. Await the shared pool closure.
    await this.postgres.onApplicationShutdown();
    clearTimeout(this.deadline);
  }
}
