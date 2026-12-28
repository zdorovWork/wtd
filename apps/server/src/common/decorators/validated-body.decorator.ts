import { Body, type Type, ValidationPipe } from "@nestjs/common";

export const ValidatedBody = <T extends object>(dto: Type<T>) =>
  Body(
    new ValidationPipe({
      expectedType: dto,
      transform: true,
      whitelist: true,
    }),
  );
