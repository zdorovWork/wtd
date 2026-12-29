import { AsyncLocalStorage } from "node:async_hooks";

export type TCategorySlug = "games" | "movies";
export type TAttempt = {
  requestId: string;
  startedAt: number;
  category?: TCategorySlug;
  answerCount?: number;
  dbMs?: number;
  engineMs?: number;
};

export class RequestContext {
  private readonly storage = new AsyncLocalStorage<TAttempt>();
  run<T>(attempt: TAttempt, callback: () => T) {
    return this.storage.run(attempt, callback);
  }
  get(): Readonly<TAttempt> | undefined {
    return this.storage.getStore();
  }

  async measureDatabase<T>(load: () => Promise<T>): Promise<T> {
    const attempt = this.storage.getStore();
    const start = performance.now();
    try {
      return await load();
    } finally {
      if (attempt) attempt.dbMs = millisecondsSince(start);
    }
  }
  readonly measureEngine = <T>(compute: () => T): T => {
    const attempt = this.storage.getStore();
    const start = performance.now();
    try {
      return compute();
    } finally {
      if (attempt) attempt.engineMs = millisecondsSince(start);
    }
  };
  setCategory(category: TCategorySlug) {
    const attempt = this.storage.getStore();
    if (attempt) attempt.category = category;
  }
  setAnswerCount(count: number) {
    const attempt = this.storage.getStore();
    if (attempt) attempt.answerCount = count;
  }
}

export const millisecondsSince = (start: number) =>
  Number((performance.now() - start).toFixed(2));
