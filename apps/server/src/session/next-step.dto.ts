import { Type } from "class-transformer";
import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  Matches,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";

const ANSWERS = ["yes", "probably", "dontKnow", "probablyNot", "no"] as const;

export class GivenAnswerDto {
  @IsString()
  @Matches(/\S/)
  questionId!: string;

  @IsIn(ANSWERS)
  answer!: (typeof ANSWERS)[number];
}

export class NextStepBodyDto {
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => GivenAnswerDto)
  answers!: GivenAnswerDto[];

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  rejectedAtCount?: number;
}
