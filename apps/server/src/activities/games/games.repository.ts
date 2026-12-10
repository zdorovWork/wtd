import { Inject, Injectable } from "@nestjs/common";
import { PostgresService } from "../../postgres";
import type { TGameRow } from "./types";

type TGameTagLinkRow = [game_slug: string, tag_id: string];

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

  async listTagLinks(): Promise<TGameTagLinkRow[]> {
    const result = await this.postgres.pool.query<TGameTagLinkRow>({
      rowMode: "array",
      text: "SELECT game_slug, tag_id FROM games_tag_links ORDER BY game_slug, tag_id",
    });
    return result.rows;
  }

  async findBySlugs(slugs: string[]): Promise<Omit<TGameRow, "tags">[]> {
    const result = await this.postgres.pool.query<Omit<TGameRow, "tags">>(
      `SELECT slug, title, description, year, genres, platforms, play_modes
      FROM games WHERE slug = ANY($1::text[])
      ORDER BY array_position($1::text[], slug)`,
      [slugs],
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
