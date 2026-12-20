import { BadRequestException } from "@nestjs/common";
import { getNextStep, type TTagLink } from "../engine/recommendation";
import type { Activity, Question } from "../types";
import type { NextStepBodyDto } from "./next-step.dto";

export type TNextStepResponse =
  | {
      kind: "question";
      question: { id: string; text: string };
      answeredCount: number;
    }
  | { kind: "recommendation"; activities: Activity[] }
  | { kind: "activityWish" };

export const presentNextStep = (
  questions: Question[],
  links: readonly TTagLink[],
  body: NextStepBodyDto,
) => {
  const questionIds = new Set(questions.map((question) => question.id));
  const unknownQuestion = body.answers.find(
    (given) => !questionIds.has(given.questionId),
  );
  if (unknownQuestion) {
    throw new BadRequestException("Unknown question id");
  }

  const step = getNextStep({
    links,
    questions,
    answers: body.answers,
    rejectedAtCount: body.rejectedAtCount,
  });

  if (step.kind === "question") {
    return {
      kind: "question" as const,
      question: { id: step.question.id, text: step.question.text },
      answeredCount: step.answeredCount,
    };
  }

  return step;
};
