import type { TMovieQuestion, TMovieQuestionRow } from "../types";

export const rowToQuestion = (row: TMovieQuestionRow): TMovieQuestion => ({
  id: row.id,
  tagId: row.tag_id,
  text: row.text,
});
