import type { TGameQuestion, TGameQuestionRow } from "../types";

export const rowToQuestion = (row: TGameQuestionRow): TGameQuestion => ({
  id: row.id,
  tagId: row.tag_id,
  text: row.text,
});
