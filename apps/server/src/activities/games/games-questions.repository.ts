import { Inject, Injectable } from "@nestjs/common";
import { PostgresService } from "../../postgres";
import type { TGameQuestionRow } from "./types";

@Injectable()
export class GamesQuestionsRepository {
  constructor(
    @Inject(PostgresService) private readonly postgres: PostgresService,
  ) {}

  async list(): Promise<TGameQuestionRow[]> {
    const result = await this.postgres.pool.query<TGameQuestionRow>(
      `
        SELECT id, tag_id, text
        FROM games_questions
        ORDER BY position
      `,
    );

    return result.rows;
  }
}
