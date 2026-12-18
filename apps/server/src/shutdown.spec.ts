import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Pool } from "pg";
import { APP_CONFIG, loadConfig } from "./config";
import { PostgresModule } from "./postgres.module";
import { ShutdownService } from "./shutdown";

const createServer = async () => {
  const module = await Test.createTestingModule({ imports: [PostgresModule] })
    .overrideProvider(APP_CONFIG)
    .useValue({ ...loadConfig(), shutdownTimeoutMs: 100 })
    .compile();
  const app = module.createNestApplication();
  await app.init();
  return app;
};

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it.each(["HTTP draining", "Postgres closure"])(
  "exits at the shared deadline when %s stalls",
  async (stage) => {
    const app = await createServer();
    const error = jest.spyOn(Logger.prototype, "error").mockImplementation();
    const exit = jest.spyOn(process, "exit").mockImplementation();
    jest.useFakeTimers();
    let release!: () => void;
    const stalled = new Promise<void>((resolve) => {
      release = resolve;
    });
    if (stage === "HTTP draining") {
      jest.spyOn(app.getHttpAdapter(), "close").mockReturnValue(stalled);
    } else {
      jest
        .spyOn(app.getHttpAdapter(), "close")
        .mockImplementation(
          () => new Promise<void>((resolve) => setTimeout(resolve, 60)),
        );
      jest.spyOn(Pool.prototype, "end").mockImplementation(() => stalled);
    }
    const closing = app.close();
    try {
      await jest.advanceTimersByTimeAsync(99);
      expect(exit).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      expect(exit).toHaveBeenCalledWith(1);
      expect(error).toHaveBeenCalledWith("Shutdown timed out after 100 ms");
    } finally {
      release();
      await closing;
    }
  },
);

it("does not exit after shutdown completes", async () => {
  const app = await createServer();
  const exit = jest.spyOn(process, "exit").mockImplementation();
  jest.useFakeTimers();
  await app.close();
  await jest.advanceTimersByTimeAsync(200);
  expect(exit).not.toHaveBeenCalled();
});

it.each(["SIGINT", "SIGTERM"])(
  "logs the shutdown signal %s",
  async (signal) => {
    const app = await createServer();
    const log = jest.spyOn(Logger.prototype, "log").mockImplementation();
    jest.useFakeTimers();
    const shutdown = app.get(ShutdownService);
    shutdown.beforeApplicationShutdown(signal);
    await app.close();
    expect(log).toHaveBeenCalledWith(`Shutdown started (${signal})`);
  },
);
