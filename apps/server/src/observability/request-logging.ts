import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { RequestHandler } from "express";
import { AppLogger } from "./app-logger";
import { millisecondsSince, RequestContext } from "./request-context";

@Injectable()
export class RequestLogging {
  constructor(
    @Inject(RequestContext) private readonly context: RequestContext,
    @Inject(AppLogger) private readonly logger: AppLogger,
  ) {}
  readonly handle: RequestHandler = (req, res, next) => {
    const attempt = { startedAt: performance.now(), requestId: randomUUID() };
    res.setHeader("X-Request-ID", attempt.requestId);

    let done = false;
    const end = (interrupted: boolean) => {
      if (done) return;
      done = true;
      const statusCode = res.headersSent ? res.statusCode : undefined;
      this.context.run(attempt, () =>
        this.logger.terminal({
          method: req.method,
          route:
            req.route?.path ??
            (statusCode === 404 ? "unmatched" : "unresolved"),
          statusCode,
          durationMs: millisecondsSince(attempt.startedAt),
          interrupted,
        }),
      );
    };
    res.once("finish", () => end(false));
    res.once("close", () => end(true));
    this.context.run(attempt, next);
  };
}
