import { types } from "node:util";
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Response } from "express";

export class DatabaseUnavailableError extends Error {}

@Catch(DatabaseUnavailableError)
export class DatabaseUnavailableFilter implements ExceptionFilter {
  catch(_error: DatabaseUnavailableError, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(503).json({
      statusCode: 503,
      message: "Service unavailable",
    });
  }
}

const connectionCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EAI_AGAIN",
  "08000",
  "08001",
  "08003",
  "08006",
  "57P01",
  "57P02",
  "57P03",
  "53300",
]);

export const classifyDatabaseError = (error: unknown) => {
  if (!types.isNativeError(error)) return "unexpected";
  if ("code" in error) {
    if (typeof error.code === "string" && connectionCodes.has(error.code))
      return "connection";
    if (
      error.code === "57014" &&
      error.message === "canceling statement due to statement timeout"
    )
      return "statement";
    return "unexpected";
  }
  // pg-pool and pg can reject with plain Errors without a code.
  switch (error.message) {
    case "timeout exceeded when trying to connect":
    case "Connection terminated due to connection timeout":
    case "timeout expired":
      return "acquisition";
    case "Connection terminated unexpectedly":
      return "connection";
    default:
      return "unexpected";
  }
};
