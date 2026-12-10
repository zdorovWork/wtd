export type TAnswer = "yes" | "probably" | "dontKnow" | "probablyNot" | "no";

// One row per unique link, in catalogue order. A null tag keeps an untagged movie eligible.
export type TTagLink = readonly [slug: string, tagId: string | null];
export type TScorableQuestion = { id: string; tagId: string };
export type TGivenAnswer = { questionId: string; answer: TAnswer };
export type TSessionInput<TQuestion extends TScorableQuestion> = {
  links: readonly TTagLink[];
  questions: TQuestion[];
  answers: TGivenAnswer[];
  rejectedAtCount?: number;
};
export type TNextStep<TQuestion extends TScorableQuestion> =
  | { kind: "question"; question: TQuestion; answeredCount: number }
  | { kind: "recommendation"; slugs: string[] }
  | { kind: "activityWish" };

export const RECOMMENDATION_SIZE = 5;

/** Recommend as soon as this many activities clearly lead the rest. */
export const CLEAR_LEADER_COUNT = 1;

/** Answered questions after which wtd recommends even without clear leaders. */
export const QUESTION_LIMIT = 15;

/** Activities trailing the top score by less than this are still leading. */
export const LEADER_GAP = 2;

export const ANSWER_WEIGHTS: Record<TAnswer, number> = {
  yes: 1,
  probably: 0.5,
  dontKnow: 0,
  probablyNot: -0.5,
  no: -1,
};

const rankSlugs = ({
  links,
  questions,
  answers,
}: TSessionInput<TScorableQuestion>) => {
  const tags = new Map(questions.map((q) => [q.id, q.tagId]));
  const weights = new Map<string, number>();
  // Start each slug at the score for lacking every tag. Each matching
  // link changes that answer's contribution from -weight to +weight.
  let base = 0;
  for (const { questionId, answer } of answers) {
    const tag = tags.get(questionId);
    if (tag === undefined) continue;
    const weight = ANSWER_WEIGHTS[answer];
    base -= weight;
    weights.set(tag, (weights.get(tag) ?? 0) + weight);
  }
  const scores = new Map<string, number>();
  for (const [slug, tag] of links) {
    const weight = tag === null ? 0 : (weights.get(tag) ?? 0);
    scores.set(slug, (scores.get(slug) ?? base) + 2 * weight);
  }
  // Stable sorting preserves catalogue order for ties.
  return [...scores].sort((a, b) => b[1] - a[1]);
};

const bestSplit = <TQuestion extends TScorableQuestion>(
  { links, questions, answers }: TSessionInput<TQuestion>,
  leaders: Set<string>,
) => {
  const answered = new Set(answers.map((a) => a.questionId));
  const counts = new Map<string, number>();
  for (const [slug, tag] of links) {
    if (tag !== null && leaders.has(slug))
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  let best: TQuestion | undefined;
  let balance = 0;
  for (const question of questions) {
    if (answered.has(question.id)) continue;
    const count = counts.get(question.tagId) ?? 0;
    const split = Math.min(count, leaders.size - count);
    if (split > balance) {
      balance = split;
      best = question;
    }
  }
  return best;
};

export const getNextStep = <TQuestion extends TScorableQuestion>(
  input: TSessionInput<TQuestion>,
): TNextStep<TQuestion> => {
  const { answers, rejectedAtCount } = input;
  const ranked = rankSlugs(input);
  const top = ranked[0]?.[1] ?? 0;
  const leaders = ranked
    .filter(([, score]) => score > top - LEADER_GAP)
    .map(([slug]) => slug);
  const recommend = (slugs: string[]) => ({
    kind: "recommendation" as const,
    slugs: slugs.slice(0, RECOMMENDATION_SIZE),
  });
  const wasRejected = rejectedAtCount !== undefined;
  if (!wasRejected && leaders.length <= CLEAR_LEADER_COUNT)
    return recommend(leaders);
  if (answers.length - (rejectedAtCount ?? 0) >= QUESTION_LIMIT)
    return recommend(
      ranked.slice(0, RECOMMENDATION_SIZE).map(([slug]) => slug),
    );
  const question = bestSplit(input, new Set(leaders));
  if (!question)
    return wasRejected ? { kind: "activityWish" } : recommend(leaders);
  return { kind: "question", question, answeredCount: answers.length };
};
