import { ConsoleLogger, type LogLevel } from "@nestjs/common";
import type { RequestContext } from "./request-context";
import { safeCause } from "./safe-cause";
import { createReporter, type THttpFailure, type TTransport } from "./sentry";

type TStream = { write(line: string): unknown };
export type TOutput = { stdout: TStream; stderr: TStream };
const levels: LogLevel[] = [
  "verbose",
  "debug",
  "log",
  "warn",
  "error",
  "fatal",
];
export const idleConnectionLost = "Idle Postgres connection lost";
const safeMessages = new Set([
  "Starting Nest application...",
  "Nest application successfully started",

  "Postgres statement timeout",
  "Postgres pool closed",
  "Shutdown started (SIGINT)",
  "Shutdown started (SIGTERM)",
]);

function diagnostic(message: unknown) {
  if (typeof message === "string" && safeMessages.has(message))
    return { msg: message };
  if (
    typeof message === "string" &&
    /^Shutdown timed out after \d+ ms$/.test(message)
  )
    return { msg: message };
  if (message && typeof message === "object" && "message" in message) {
    const msg = message.message;
    const keys =
      msg === "Postgres pool configured"
        ? [
            "poolMax",
            "idleTimeoutMs",
            "connectionTimeoutMs",
            "statementTimeoutMs",
            "shutdownTimeoutMs",
          ]
        : msg === "Postgres acquisition timeout"
          ? ["totalCount", "idleCount", "waitingCount"]
          : undefined;
    if (keys) {
      const fields: Record<string, number> = {};
      for (const key of keys) {
        const value = Reflect.get(message, key);
        if (Number.isSafeInteger(value)) fields[key] = value;
      }
      return { msg, ...fields };
    }
  }
  return { msg: "Application diagnostic" };
}

type TOutcome = {
  method: string;
  route: string;
  statusCode?: number;
  durationMs: number;
  interrupted: boolean;
};

export class AppLogger extends ConsoleLogger {
  private readonly environment =
    ["preview", "production", "development"].find(
      (value) => value === process.env.VERCEL_ENV,
    ) ?? "local";
  private readonly deployed =
    this.environment === "preview" || this.environment === "production";
  private readonly release = /^[a-f0-9]{40}$/i.test(
    process.env.VERCEL_GIT_COMMIT_SHA ?? "",
  )
    ? (process.env.VERCEL_GIT_COMMIT_SHA ?? "unknown")
    : this.deployed
      ? "unknown"
      : "local";

  private readonly reporter: ReturnType<typeof createReporter>;
  constructor(
    private readonly requests: RequestContext,
    private readonly output: TOutput = process,
    transport?: TTransport,
  ) {
    super();
    const stage =
      this.environment === "preview" &&
      process.env.VERCEL_GIT_COMMIT_REF !== "develop";
    this.reporter = stage
      ? undefined
      : createReporter(this.environment, this.release, transport);
    const configured = stage ? "error" : process.env.LOG_LEVEL;
    const level = levels.find((value) => value === configured);
    this.setLogLevels(
      levels.slice(levels.indexOf(level ?? (this.deployed ? "log" : "debug"))),
    );
    if (configured !== undefined && !level)
      this.emit("warn", { msg: "Invalid LOG_LEVEL, using default" });
    if (this.release === "unknown")
      this.emit("warn", { msg: "Missing or invalid VERCEL_GIT_COMMIT_SHA" });
  }

  private emit(level: LogLevel, fields: object) {
    if (!this.isLevelEnabled(level)) return;
    const { requestId, category, answerCount } = this.requests.get() ?? {};
    const stream =
      level === "error" || level === "fatal"
        ? this.output.stderr
        : this.output.stdout;
    stream.write(
      `${JSON.stringify({
        level,
        time: new Date().toISOString(),
        service: "wtd-server",
        environment: this.environment,
        release: this.release,
        requestId,
        category,
        answerCount,
        ...fields,
      })}\n`,
    );
  }

  private report(error: unknown, http?: THttpFailure) {
    const cause = safeCause(error);
    const eventId = this.reporter?.capture(
      cause,
      http ? this.requests.get() : undefined,
      http,
    );
    const stack =
      cause.frames
        .map(({ filename, lineno, colno }) => `${filename}:${lineno}:${colno}`)
        .join("\n") || "Unavailable";
    return {
      errorType: cause.errorType,
      errorMessage: cause.errorMessage,
      stack,
      eventId,
    };
  }
  failure(error: unknown, http: THttpFailure) {
    this.emit("error", {
      event: "http.request.failed",
      msg: "HTTP request failed",
      ...this.report(error, http),
    });
  }
  async startupFailure(error: unknown) {
    this.emit("fatal", { msg: "Server startup failed", ...this.report(error) });
    await this.flush();
  }
  async flush() {
    try {
      await this.reporter?.flush();
    } catch {
      this.emit("warn", { msg: "Sentry flush failed" });
    }
  }
  terminal({ method, route, statusCode, durationMs, interrupted }: TOutcome) {
    const { dbMs, engineMs } = this.requests.get() ?? {};
    this.emit(
      interrupted || statusCode === 429
        ? "warn"
        : statusCode && statusCode >= 500
          ? "error"
          : "log",
      {
        event: interrupted
          ? "http.request.interrupted"
          : "http.request.completed",
        msg: interrupted
          ? "HTTP request interrupted"
          : "HTTP request completed",
        method,
        route,
        statusCode,
        durationMs,
        interrupted,
        dbMs,
        engineMs,
      },
    );
  }
  override log(message: unknown) {
    this.emit("log", diagnostic(message));
  }
  override warn(message: unknown) {
    this.emit("warn", diagnostic(message));
  }
  override error(message: unknown, error?: unknown) {
    if (message === idleConnectionLost) {
      this.emit("error", { msg: message, ...this.report(error) });
      return;
    }
    this.emit("error", diagnostic(message));
  }
  override fatal(message: unknown) {
    this.emit("fatal", diagnostic(message));
  }
  override debug(message: unknown) {
    this.emit("debug", diagnostic(message));
  }
  override verbose(message: unknown) {
    this.emit("verbose", diagnostic(message));
  }
}
