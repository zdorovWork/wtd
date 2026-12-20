import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Response } from "express";
import {
  DatabaseUnavailableError,
  UnexpectedDatabaseError,
} from "./database-error";

@Catch(DatabaseUnavailableError, UnexpectedDatabaseError)
export class DatabaseUnavailableFilter implements ExceptionFilter {
  catch(
    error: DatabaseUnavailableError | UnexpectedDatabaseError,
    host: ArgumentsHost,
  ) {
    const body =
      error instanceof UnexpectedDatabaseError
        ? { statusCode: 500, message: "Internal server error" }
        : { statusCode: 503, message: "Service unavailable" };
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(body.statusCode)
      .json(body);
  }
}
