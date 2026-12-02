import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { NextStepBodyDto } from "../../session/next-step.dto";
import {
  type NextStepResponse,
  presentNextStep,
} from "../../session/present-next-step";
import { rowToMovie } from "./helpers/row-to-movie";
import { rowToQuestion } from "./helpers/row-to-question";
import { MoviesRepository } from "./movies.repository";
import { MoviesQuestionsRepository } from "./movies-questions.repository";
import type { TMovie } from "./types";

@Injectable()
export class MoviesService {
  constructor(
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

  async computeNextStep(body: NextStepBodyDto): Promise<NextStepResponse> {
    const [questionRows, movieRows] = await Promise.all([
      this.moviesQuestionsRepository.list(),
      this.moviesRepository.list(),
    ]);

    return presentNextStep(
      questionRows.map(rowToQuestion),
      movieRows.map(rowToMovie),
      body,
    );
  }
}
