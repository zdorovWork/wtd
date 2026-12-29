import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { GamesController } from "../activities/games/games.controller";
import { GamesService } from "../activities/games/games.service";
import { MoviesController } from "../activities/movies/movies.controller";
import { MoviesService } from "../activities/movies/movies.service";
import { RequestContext } from "../observability/request-context";
import { GivenAnswerDto, NextStepBodyDto } from "./next-step.dto";

describe.each([
  { category: "games", controller: GamesController, service: GamesService },
  { category: "movies", controller: MoviesController, service: MoviesService },
])("POST /api/$category/next-step", ({ category, controller, service }) => {
  describe.each([true, false])("parameter metadata enabled: %s", (enabled) => {
    let app: INestApplication;
    const computeNextStep = jest
      .fn()
      .mockResolvedValue({ kind: "activityWish" });
    const post = (body: object) =>
      request(app.getHttpServer())
        .post(`/api/${category}/next-step`)
        .send(body);

    beforeAll(async () => {
      const target = controller.prototype;
      const key = "design:paramtypes";
      const method = "computeNextStep";
      const original = Reflect.getOwnMetadata(key, target, method);
      expect(original).toEqual([NextStepBodyDto]);
      try {
        if (!enabled) {
          Reflect.deleteMetadata(key, target, method);
          expect(Reflect.getMetadata(key, target, method)).toBeUndefined();
        }
        const module = await Test.createTestingModule({
          controllers: [controller],
          providers: [
            RequestContext,
            { provide: service, useValue: { computeNextStep } },
          ],
        }).compile();
        app = module.createNestApplication();
        app.setGlobalPrefix("api");
        await app.init();
      } finally {
        Reflect.defineMetadata(key, original, target, method);
      }
    });
    afterAll(() => app?.close());
    beforeEach(() => {
      computeNextStep.mockClear();
    });

    const answer = { questionId: " q1 ", answer: "yes" };
    it.each([
      ["answers", {}],
      ...[null, "bad", {}, 1].map(
        (answers) => ["answers", { answers }] as const,
      ),
      ...[null, [], [answer], "yes", 42].map(
        (value) => ["answers", { answers: [value] }] as const,
      ),
      ...[undefined, null, 1, "", "   "].map(
        (questionId) =>
          [
            "answers.0.questionId",
            { answers: [{ ...answer, questionId }] },
          ] as const,
      ),
      ...[undefined, null, 1, "bad"].map(
        (value) =>
          [
            "answers.0.answer",
            { answers: [{ ...answer, answer: value }] },
          ] as const,
      ),
      ...[null, "2", -1, 0.5].map(
        (rejectedAtCount) =>
          ["rejectedAtCount", { answers: [], rejectedAtCount }] as const,
      ),
    ] as const)("rejects invalid %s in %j", async (field, body) => {
      const response = await post(body);
      expect(computeNextStep).not.toHaveBeenCalled();
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        statusCode: 400,
        error: "Bad Request",
        message: expect.arrayContaining([expect.stringContaining(field)]),
      });
    });

    it("accepts empty answers without a rejection", async () => {
      await post({ answers: [] }).expect(200);
      expect(computeNextStep).toHaveBeenCalledTimes(1);
      expect(computeNextStep).toHaveBeenCalledWith({ answers: [] });
    });

    it.each([0, 2])(
      "transforms and whitelists both levels with rejectedAtCount %i",
      async (rejectedAtCount) => {
        const answers = [
          "yes",
          "probably",
          "dontKnow",
          "probablyNot",
          "no",
        ].map((value, index) => ({
          questionId: ` q${index} `,
          answer: value,
        }));
        await post({
          extra: true,
          rejectedAtCount,
          answers: answers.map((entry) => ({ ...entry, extra: true })),
        }).expect(200);
        expect(computeNextStep).toHaveBeenCalledTimes(1);
        const [body] = computeNextStep.mock.calls[0];
        expect(body).toBeInstanceOf(NextStepBodyDto);
        expect(body).toEqual({ answers, rejectedAtCount });
        for (const entry of body.answers)
          expect(entry).toBeInstanceOf(GivenAnswerDto);
      },
    );
  });
});
