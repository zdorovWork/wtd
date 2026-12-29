import {
  type CallHandler,
  type ExecutionContext,
  Global,
  Inject,
  Injectable,
  Module,
  type NestInterceptor,
  type PipeTransform,
} from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import type { Response } from "express";
import type { NextStepBodyDto } from "../session/next-step.dto";
import { AppLogger } from "./app-logger";
import { RequestContext, type TCategorySlug } from "./request-context";
import { RequestLogging } from "./request-logging";
import { prepareServerTiming } from "./server-timing";

export const NextStepTiming = Reflector.createDecorator<void, boolean>({
  transform: () => true,
});
export const RequestCategory = Reflector.createDecorator<TCategorySlug>();

@Injectable()
class RequestInterceptor implements NestInterceptor {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RequestContext) private readonly context: RequestContext,
  ) {}
  intercept(host: ExecutionContext, next: CallHandler) {
    const category = this.reflector.get(RequestCategory, host.getClass());
    if (category) this.context.setCategory(category);
    const attempt = this.context.get();
    if (attempt && this.reflector.get(NextStepTiming, host.getHandler()))
      prepareServerTiming(host.switchToHttp().getResponse<Response>(), attempt);
    return next.handle();
  }
}

@Injectable()
export class AnswerCountPipe implements PipeTransform {
  constructor(
    @Inject(RequestContext) private readonly context: RequestContext,
  ) {}
  transform(body: NextStepBodyDto) {
    this.context.setAnswerCount(body.answers.length);
    return body;
  }
}

@Global()
@Module({})
class ObservabilityModule {}
export function registerObservability(
  context: RequestContext,
  logger: AppLogger,
) {
  return {
    module: ObservabilityModule,
    providers: [
      { provide: RequestContext, useValue: context },
      { provide: AppLogger, useValue: logger },
      RequestLogging,
      { provide: APP_INTERCEPTOR, useClass: RequestInterceptor },
    ],
    exports: [RequestContext, AppLogger],
  };
}
