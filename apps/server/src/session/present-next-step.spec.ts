import { BadRequestException } from "@nestjs/common";
import type { Question } from "../types";
import { presentNextStep } from "./present-next-step";

const questions: Question[] = [
  {
    id: "q-split",
    tagId: "split",
    text: "Want the split tag?",
  },
  {
    id: "q-other",
    tagId: "other",
    text: "Want the other tag?",
  },
];

const links = [
  ["a0", "split"],
  ["a1", "split"],
  ["a2", "split"],
  ["a3", "other"],
  ["a4", "other"],
  ["a5", "other"],
] as const;

describe("presentNextStep", () => {
  it("rejects an unknown question id", () => {
    expect(() =>
      presentNextStep(questions, links, {
        answers: [{ questionId: "no-such-question", answer: "yes" }],
      }),
    ).toThrow(BadRequestException);
  });

  it("returns a session question as id and text", () => {
    expect(presentNextStep(questions, links, { answers: [] })).toEqual({
      kind: "question",
      question: { id: "q-split", text: "Want the split tag?" },
      answeredCount: 0,
    });
  });

  it("returns a recommendation when a single leader stands out", () => {
    const step = presentNextStep(
      questions,
      [
        ["a0", "split"],
        ["a0", "other"],
        ["a1", "split"],
        ["a2", null],
      ],
      {
        answers: [
          { questionId: "q-split", answer: "yes" },
          { questionId: "q-other", answer: "yes" },
        ],
      },
    );

    expect(step.kind).toBe("recommendation");
  });

  it("returns the remaining leaders when no remaining question splits them", () => {
    const step = presentNextStep(questions, links, {
      answers: [
        { questionId: "q-split", answer: "dontKnow" },
        { questionId: "q-other", answer: "dontKnow" },
      ],
    });

    expect(step.kind).toBe("recommendation");
    if (step.kind === "recommendation") {
      expect(step.slugs).toEqual(["a0", "a1", "a2", "a3", "a4"]);
    }
  });

  it("returns an activity wish after a rejection when no remaining question splits the leaders", () => {
    expect(
      presentNextStep(questions, links, {
        answers: [
          { questionId: "q-split", answer: "dontKnow" },
          { questionId: "q-other", answer: "dontKnow" },
        ],
        rejectedAtCount: 2,
      }),
    ).toEqual({ kind: "activityWish" });
  });
});
