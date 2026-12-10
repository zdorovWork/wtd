import { Inject, Injectable } from "@nestjs/common";
import { PostgresService } from "../../postgres";
import type { TMovieRow } from "./types";

type TMovieTagLinkRow = [movie_slug: string, tag_id: string];

const movieSelect = `
  SELECT
    g.slug,
    g.title,
    g.description,
    g.year,
    g.genres,
    g.runtime_minutes,
    g.director,
    COALESCE(
      (
        SELECT array_agg(gt.tag_id ORDER BY gt.tag_id)
        FROM movies_tag_links gt
        WHERE gt.movie_slug = g.slug
      ),
      '{}'
    ) AS tags
  FROM movies g
`;

@Injectable()
export class MoviesRepository {
  constructor(
    @Inject(PostgresService) private readonly postgres: PostgresService,
  ) {}

  async listTagLinks(): Promise<TMovieTagLinkRow[]> {
    const result = await this.postgres.pool.query<TMovieTagLinkRow>({
      rowMode: "array",
      text: "SELECT movie_slug, tag_id FROM movies_tag_links ORDER BY movie_slug, tag_id",
    });
    return result.rows;
  }

  async findBySlugs(slugs: string[]): Promise<Omit<TMovieRow, "tags">[]> {
    const result = await this.postgres.pool.query<Omit<TMovieRow, "tags">>(
      `SELECT slug, title, description, year, genres, runtime_minutes, director
      FROM movies WHERE slug = ANY($1::text[])
      ORDER BY array_position($1::text[], slug)`,
      [slugs],
    );
    return result.rows;
  }

  async findBySlug(slug: string): Promise<TMovieRow | null> {
    const result = await this.postgres.pool.query<TMovieRow>(
      `${movieSelect} WHERE g.slug = $1`,
      [slug],
    );
    const row = result.rows[0];

    return row ?? null;
  }
}
