import type { TGame, TGameRow } from "../types";

export const rowToGame = (row: TGameRow): TGame => ({
  category: "games",
  slug: row.slug,
  title: row.title,
  description: row.description,
  year: row.year,
  genres: row.genres,
  platforms: row.platforms,
  playModes: row.play_modes,
  tags: row.tags,
});
