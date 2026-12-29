import {
  type ArgumentsHost,
  Catch,
  HttpException,
  type HttpServer,
} from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import type { Request } from "express";
import { DatabaseUnavailableError } from "../database-error";
import type { AppLogger } from "./app-logger";

@Catch()
export class HttpExceptionFilter extends BaseExceptionFilter {
  constructor(
    adapter: HttpServer,
    private readonly appLogger: AppLogger,
  ) {
    super(adapter);
  }
  override async catch(error: unknown, host: ArgumentsHost) {
    const exception = this.asHttpException(error);
    if (
      exception.getStatus() >= 500 &&
      !(error instanceof DatabaseUnavailableError)
    ) {
      const req = host.switchToHttp().getRequest<Request>();
      this.appLogger.failure(error, {
        method: req.method,
        route: req.route?.path ?? "unresolved",
        statusCode: exception.getStatus(),
      });
      await this.appLogger.flush();
    }
    // Delegate response handling with a known HTTP exception so Nest never logs the raw error.
    super.catch(exception, host);
  }
  private asHttpException(error: unknown) {
    if (error instanceof HttpException) return error;
    if (error instanceof DatabaseUnavailableError)
      return new HttpException("Service unavailable", 503);
    if (this.isHttpError(error))
      return new HttpException(
        this.getHttpErrorMessage(error),
        error.statusCode,
      );
    return new HttpException("Internal server error", 500);
  }
}
