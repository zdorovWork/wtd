import "reflect-metadata";
import { initializeApp } from "./create-app";
import { AppLogger } from "./observability/app-logger";
import { RequestContext } from "./observability/request-context";

const bootstrap = async () => {
  const context = new RequestContext();
  const logger = new AppLogger(context);
  try {
    const app = await initializeApp(context, logger);
    app.enableShutdownHooks(["SIGTERM", "SIGINT"]);
    await app.listen(process.env.PORT ?? 3001);
  } catch (error) {
    await logger.startupFailure(error);
    process.exit(1);
  }
};

void bootstrap();
