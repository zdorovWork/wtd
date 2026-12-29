import { Inject, Injectable, NotFoundException } from "@nestjs/common";

import { RequestContext } from "../../observability/request-context";
import type { NextStepBodyDto } from "../../session/next-step.dto";
import {
  presentNextStep,
  type TNextStepResponse,
} from "../../session/present-next-step";
import { rowToMovie } from "./helpers/row-to-movie";
import { rowToQuestion } from "./helpers/row-to-question";
import { MoviesRepository } from "./movies.repository";
import { MoviesQuestionsRepository } from "./movies-questions.repository";
import type { TMovie } from "./types";

@Injectable()
export class MoviesService {
  constructor(
    @Inject(RequestContext) private readonly context: RequestContext,
    @Inject(MoviesRepository)
    private readonly moviesRepository: MoviesRepository,
    @Inject(MoviesQuestionsRepository)
    private readonly moviesQuestionsRepository: MoviesQuestionsRepository,
  ) {}

  async getActivity(slug: string): Promise<TMovie> {
    const row = await this.moviesRepository.findBySlug(slug);
    if (!row) {
      throw new NotFoundException();
    }

    return rowToMovie(row);
  }

  async computeNextStep(body: NextStepBodyDto): Promise<TNextStepResponse> {
    const [questionRows, links] = await this.context.measureDatabase(() =>
      Promise.all([
        this.moviesQuestionsRepository.list(),
        this.moviesRepository.listTagLinks(),
      ]),
    );

    const step = presentNextStep(
      questionRows.map(rowToQuestion),
      links,
      body,
      this.context.measureEngine,
    );
    if (step.kind !== "recommendation") return step;
    if (!step.slugs.length) return { kind: "recommendation", activities: [] };
    const rows = await this.moviesRepository.findBySlugs(step.slugs);
    const tags = new Map(step.slugs.map((slug) => [slug, [] as string[]]));
    for (const [slug, tag] of links) tags.get(slug)?.push(tag);
    return {
      kind: "recommendation",
      activities: rows.map((row) =>
        rowToMovie({ ...row, tags: tags.get(row.slug) ?? [] }),
      ),
    };
  }
}
