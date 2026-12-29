import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { AppLogger, type TOutput } from "./observability/app-logger";
import { HttpExceptionFilter } from "./observability/http-exception.filter";
import { registerObservability } from "./observability/observability.module";
import { RequestContext } from "./observability/request-context";
import { RequestLogging } from "./observability/request-logging";
import type { TTransport } from "./observability/sentry";

export const createApp = async (
  output?: TOutput,
  transport?: TTransport,
): Promise<NestExpressApplication> => {
  const context = new RequestContext();
  const logger = new AppLogger(context, output, transport);
  return initializeApp(context, logger);
};
export const initializeApp = async (
  context: RequestContext,
  logger: AppLogger,
) => {
  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: AppModule,
      imports: [registerObservability(context, logger)],
    },
    { logger, abortOnError: false },
  );
  app.use(app.get(RequestLogging).handle);
  app.useGlobalFilters(new HttpExceptionFilter(app.getHttpAdapter(), logger));
  app.setGlobalPrefix("api");
  return app;
};
