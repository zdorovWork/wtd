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

it("exits with code 1 when HTTP draining stalls", async () => {
  const app = await createServer();
  const error = jest.spyOn(Logger.prototype, "error").mockImplementation();
  const exit = jest.spyOn(process, "exit").mockImplementation();
  jest.useFakeTimers();
  let release!: () => void;
  const draining = new Promise<void>((resolve) => {
    release = resolve;
  });
  jest.spyOn(app.getHttpAdapter(), "close").mockReturnValue(draining);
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
});

it("does not exit after shutdown completes", async () => {
  const app = await createServer();
  const exit = jest.spyOn(process, "exit").mockImplementation();
  jest.useFakeTimers();
  await app.close();
  await jest.advanceTimersByTimeAsync(200);
  expect(exit).not.toHaveBeenCalled();
});

it("keeps the original deadline while Postgres closes after HTTP drains", async () => {
  const app = await createServer();
  const exit = jest.spyOn(process, "exit").mockImplementation();
  jest.spyOn(Logger.prototype, "error").mockImplementation();
  jest.useFakeTimers();
  jest
    .spyOn(app.getHttpAdapter(), "close")
    .mockImplementation(
      () => new Promise<void>((resolve) => setTimeout(resolve, 60)),
    );
  let release!: () => void;
  const ending = new Promise<void>((resolve) => {
    release = resolve;
  });
  jest.spyOn(Pool.prototype, "end").mockImplementation(() => ending);
  const closing = app.close();
  try {
    await jest.advanceTimersByTimeAsync(99);
    expect(exit).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledWith(1);
  } finally {
    release();
    await closing;
  }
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
