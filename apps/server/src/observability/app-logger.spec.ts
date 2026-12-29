import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { AppLogger } from "./app-logger";
import { RequestContext } from "./request-context";
import { RequestLogging } from "./request-logging";

const setup = (env: NodeJS.ProcessEnv = {}) => {
  jest.replaceProperty(process, "env", env);
  const stdout: string[] = [],
    stderr: string[] = [];
  const context = new RequestContext();
  const logger = new AppLogger(context, {
    stdout: { write: (line) => stdout.push(line) },
    stderr: { write: (line) => stderr.push(line) },
  });
  return { logger, context, stdout, stderr };
};
afterEach(() => {
  jest.restoreAllMocks();
});

it("writes flat UTC JSON and drops arbitrary messages and fields", () => {
  const { logger, stdout, stderr } = setup();
  logger.verbose("secret");
  logger.debug({
    message: "Postgres acquisition timeout",
    totalCount: 3,
    waitingCount: "secret",
    secret: true,
  });
  logger.log("secret");
  logger.warn("secret");
  logger.error(new Error("secret"));
  logger.fatal("secret");
  const logs = [...stdout, ...stderr].map((line) => JSON.parse(line));
  expect(stdout).toHaveLength(3);
  expect(logs.map((log) => log.level)).toEqual([
    "debug",
    "log",
    "warn",
    "error",
    "fatal",
  ]);
  expect(logs[0]).toEqual({
    level: "debug",
    msg: "Postgres acquisition timeout",
    totalCount: 3,
    time: new Date(logs[0].time).toISOString(),
    service: "wtd-server",
    release: "local",
    environment: "local",
  });
  expect(JSON.stringify(logs)).not.toContain("secret");
});

it.each(["preview", "production"])(
  "defaults to log and warns once for a missing release on %s",
  (environment) => {
    const { logger, stdout } = setup({
      VERCEL_ENV: environment,
      VERCEL_GIT_COMMIT_REF: environment === "preview" ? "develop" : "main",
      LOG_LEVEL: "info",
    });
    logger.debug("hidden");
    logger.log("ok");
    expect(stdout.map((line) => JSON.parse(line).level)).toEqual([
      "warn",
      "warn",
      "log",
    ]);
    expect(JSON.parse(stdout[2])).toMatchObject({
      environment,
      release: "unknown",
    });
  },
);

it.each(["verbose", "debug", "log", "warn", "error", "fatal"])(
  "honors %s",
  (level) => {
    const sha = "a".repeat(40);
    const { logger, stdout, stderr } = setup({
      LOG_LEVEL: level,
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "develop",
      VERCEL_GIT_COMMIT_SHA: sha,
    });
    logger.verbose("");
    logger.debug("");
    logger.log("");
    logger.warn("");
    logger.error("");
    logger.fatal("");
    const lines = [...stdout, ...stderr];
    expect(JSON.parse(lines[0])).toMatchObject({ level, release: sha });
  },
);

it.each(["feature/example", "develop-test", undefined])(
  "limits Preview to error and fatal on branch %s",
  (branch) => {
    const { logger, stdout, stderr } = setup({
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: branch,
      LOG_LEVEL: "verbose",
    });
    logger.verbose("");
    logger.debug("");
    logger.log("");
    logger.warn("");
    logger.error("");
    logger.fatal("");
    expect(stdout).toEqual([]);
    expect(stderr.map((line) => JSON.parse(line).level)).toEqual([
      "error",
      "fatal",
    ]);
  },
);

it.each(["close", "finish"])(
  "retains sent status and emits once on %s followed by close",
  (event) => {
    const { logger, context, stdout } = setup();
    const response = Object.assign(new EventEmitter(), {
      headersSent: true,
      statusCode: 202,
      setHeader: jest.fn(),
    });
    new RequestLogging(context, logger).handle(
      { method: "GET" } as Request,
      response as unknown as Response,
      () => context.setCategory("movies"),
    );
    expect(context.get()).toBeUndefined();
    response.emit(event);
    response.emit("close");
    expect(stdout).toHaveLength(1);
    expect(JSON.parse(stdout[0])).toMatchObject({
      category: "movies",
      statusCode: 202,
      interrupted: event === "close",
    });
  },
);
