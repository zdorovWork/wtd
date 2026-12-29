import type { Response } from "express";
import { millisecondsSince, type TAttempt } from "./request-context";

// Both Nest replies and exception responses commit headers through writeHead.
export function prepareServerTiming(
  response: Response,
  attempt: Readonly<TAttempt>,
) {
  const writeHead = response.writeHead;
  response.writeHead = (...args: unknown[]) => {
    const { dbMs, engineMs, startedAt } = attempt;
    const metrics = [];
    if (dbMs !== undefined) metrics.push(`db;dur=${dbMs}`);
    if (engineMs !== undefined) metrics.push(`engine;dur=${engineMs}`);
    metrics.push(`total;dur=${millisecondsSince(startedAt)}`);
    response.setHeader("Server-Timing", metrics.join(", "));
    Reflect.apply(writeHead, response, args);
    return response;
  };
}
