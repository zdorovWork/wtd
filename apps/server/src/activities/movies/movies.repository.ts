import { Inject, Injectable } from "@nestjs/common";
import { PostgresService } from "../../postgres";
import type { TMovieRow } from "./types";

const movieSelect = `
  SELECT
    m.slug,
    m.title,
    m.description,
    m.year,
    m.genres,
    m.runtime_minutes,
    m.director,
    COALESCE(
      (
        SELECT array_agg(mt.tag_id ORDER BY mt.tag_id)
        FROM movies_tag_links mt
        WHERE mt.movie_slug = m.slug
      ),
      '{}'
    ) AS tags
  FROM movies m
`;

@Injectable()
export class MoviesRepository {
  constructor(
    @Inject(PostgresService) private readonly postgres: PostgresService,
  ) {}

  async list(): Promise<TMovieRow[]> {
    const result = await this.postgres.pool.query<TMovieRow>(
      `${movieSelect} ORDER BY m.slug`,
    );

    return result.rows;
  }

  async findBySlug(slug: string): Promise<TMovieRow | null> {
    const result = await this.postgres.pool.query<TMovieRow>(
      `${movieSelect} WHERE m.slug = $1`,
      [slug],
    );
    const row = result.rows[0];

    return row ?? null;
  }
}
