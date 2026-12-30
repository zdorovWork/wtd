import { Inject, Injectable, NotFoundException } from "@nestjs/common";

import { RequestContext } from "../../observability/request-context";
import type { NextStepBodyDto } from "../../session/next-step.dto";
import {
  presentNextStep,
  type TNextStepResponse,
} from "../../session/present-next-step";
import { GamesRepository } from "./games.repository";
import { GamesQuestionsRepository } from "./games-questions.repository";
import { rowToGame } from "./helpers/row-to-games";
import { rowToQuestion } from "./helpers/row-to-question";
import type { TGame } from "./types";

@Injectable()
export class GamesService {
  constructor(
    @Inject(RequestContext) private readonly context: RequestContext,
    @Inject(GamesRepository)
    private readonly gamesRepository: GamesRepository,
    @Inject(GamesQuestionsRepository)
    private readonly gamesQuestionsRepository: GamesQuestionsRepository,
  ) {}

  async getActivity(slug: string): Promise<TGame> {
    const row = await this.gamesRepository.findBySlug(slug);
    if (!row) {
      throw new NotFoundException();
    }

    return rowToGame(row);
  }

  async computeNextStep(body: NextStepBodyDto): Promise<TNextStepResponse> {
    const [questionRows, links] = await this.context.measureDatabase(() =>
      Promise.all([
        this.gamesQuestionsRepository.list(),
        this.gamesRepository.listTagLinks(),
      ]),
    );

    const step = presentNextStep(
      questionRows.map(rowToQuestion),
      links,
      body,
      this.context.measureEngine,
    );
    // WTD-79: temporary incident exercise on the develop Preview only.
    if (
      process.env.VERCEL_ENV === "preview" &&
      process.env.VERCEL_GIT_COMMIT_REF === "develop" &&
      step.kind === "question" &&
      step.answeredCount === 3
    ) {
      const hasDefiniteAnswer = body.answers.some(
        ({ answer }) => answer === "yes" || answer === "no",
      );
      if (!hasDefiniteAnswer) {
        throw new Error("Missing definite answer");
      }
    }
    if (step.kind !== "recommendation") return step;
    if (!step.slugs.length) return { kind: "recommendation", activities: [] };
    const rows = await this.gamesRepository.findBySlugs(step.slugs);
    const tags = new Map(step.slugs.map((slug) => [slug, [] as string[]]));
    for (const [slug, tag] of links) tags.get(slug)?.push(tag);
    return {
      kind: "recommendation",
      activities: rows.map((row) =>
        rowToGame({ ...row, tags: tags.get(row.slug) ?? [] }),
      ),
    };
  }
}
