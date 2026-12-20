import type { TMovie, TMovieRow } from "../types";

export const rowToMovie = (row: TMovieRow): TMovie => ({
  category: "movies",
  slug: row.slug,
  title: row.title,
  description: row.description,
  year: row.year,
  genres: row.genres,
  runtimeMinutes: row.runtime_minutes,
  director: row.director,
  tags: row.tags,
});
