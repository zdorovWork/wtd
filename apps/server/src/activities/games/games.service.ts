import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { NextStepBodyDto } from "../../session/next-step.dto";
import {
  type NextStepResponse,
  presentNextStep,
} from "../../session/present-next-step";
import { GamesRepository } from "./games.repository";
import { GamesQuestionsRepository } from "./games-questions.repository";
import { rowToGame } from "./helpers/row-to-games";
import { rowToQuestion } from "./helpers/row-to-question";
import type { TGame } from "./types";

@Injectable()
export class GamesService {
  constructor(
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

  async computeNextStep(body: NextStepBodyDto): Promise<NextStepResponse> {
    const [questionRows, gameRows] = await Promise.all([
      this.gamesQuestionsRepository.list(),
      this.gamesRepository.list(),
    ]);

    return presentNextStep(
      questionRows.map(rowToQuestion),
      gameRows.map(rowToGame),
      body,
    );
  }
}
