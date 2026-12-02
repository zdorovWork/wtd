import { Inject, Injectable } from "@nestjs/common";
import { PostgresService } from "../../postgres";
import type { TGameRow } from "./types";

const gameSelect = `
  SELECT
    g.slug,
    g.title,
    g.description,
    g.year,
    g.genres,
    g.platforms,
    g.play_modes,
    COALESCE(
      (
        SELECT array_agg(gt.tag_id ORDER BY gt.tag_id)
        FROM games_tag_links gt
        WHERE gt.game_slug = g.slug
      ),
      '{}'
    ) AS tags
  FROM games g
`;

@Injectable()
export class GamesRepository {
  constructor(
    @Inject(PostgresService) private readonly postgres: PostgresService,
  ) {}

  async list(): Promise<TGameRow[]> {
    const result = await this.postgres.pool.query<TGameRow>(
      `${gameSelect} ORDER BY g.slug`,
    );

    return result.rows;
  }

  async findBySlug(slug: string): Promise<TGameRow | null> {
    const result = await this.postgres.pool.query<TGameRow>(
      `${gameSelect} WHERE g.slug = $1`,
      [slug],
    );
    const row = result.rows[0];

    return row ?? null;
  }
}
