import {
  Body,
  type PipeTransform,
  type Type,
  ValidationPipe,
} from "@nestjs/common";

export const ValidatedBody = <T extends object>(
  dto: Type<T>,
  ...pipes: Type<PipeTransform>[]
) =>
  Body(
    new ValidationPipe({
      expectedType: dto,
      transform: true,
      whitelist: true,
    }),
    ...pipes,
  );
