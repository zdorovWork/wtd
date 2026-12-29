import "reflect-metadata";
import type { RequestListener } from "node:http";
import { initializeApp } from "./create-app";
import { AppLogger } from "./observability/app-logger";
import { RequestContext } from "./observability/request-context";

const bootstrap = async (): Promise<RequestListener> => {
  const context = new RequestContext();
  const logger = new AppLogger(context);
  try {
    const app = await initializeApp(context, logger);
    app.enableShutdownHooks(["SIGTERM", "SIGINT"]);
    if (process.env.VERCEL) await app.init();
    else await app.listen(process.env.PORT ?? 3001);
    return app.getHttpAdapter().getInstance();
  } catch (error) {
    await logger.startupFailure(error);
    process.exit(1);
  }
};

// Vercel loads the handler synchronously. Concurrent requests share one Nest startup.
const ready = bootstrap();
const handler: RequestListener = async (request, response) => {
  const serve = await ready;
  serve(request, response);
};

export = handler;
