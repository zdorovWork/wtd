import { Inject, Injectable } from "@nestjs/common";
import { PostgresService } from "../../postgres";
import type { TMovieQuestionRow } from "./types";

@Injectable()
export class MoviesQuestionsRepository {
  constructor(
    @Inject(PostgresService) private readonly postgres: PostgresService,
  ) {}

  async list(): Promise<TMovieQuestionRow[]> {
    const result = await this.postgres.pool.query<TMovieQuestionRow>(
      `
        SELECT id, tag_id, text
        FROM movies_questions
        ORDER BY position
      `,
    );

    return result.rows;
  }
}
