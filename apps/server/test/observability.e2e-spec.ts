import { get, type Server } from "node:http";
import {
  type Event,
  getIsolationScope,
  type makeNodeTransport,
} from "@sentry/nestjs";
import request from "supertest";
import { GamesRepository } from "../src/activities/games/games.repository";
import { GamesQuestionsRepository } from "../src/activities/games/games-questions.repository";
import { MoviesRepository } from "../src/activities/movies/movies.repository";
import { gameQuestions } from "../src/catalogue/game-questions";
import { movieQuestions } from "../src/catalogue/movie-questions";
import { loadConfig } from "../src/config";
import { createApp } from "../src/create-app";
import * as engine from "../src/engine/recommendation";
import { migrate } from "../src/migrate";
import { seed } from "../src/seed";
import { captureLogs } from "./capture-logs";

type TEnvelope = Parameters<ReturnType<typeof makeNodeTransport>["send"]>[0];
const envelopes: TEnvelope[] = [];
const events = () =>
  envelopes.flatMap(([, items]) =>
    items.map(([, payload]) => payload as Event),
  );
let app: Awaited<ReturnType<typeof createApp>>;
const { lines, records, output } = captureLogs();
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  process.env.SENTRY_DSN = "https://public@example.invalid/1";
  const { databaseUrl } = loadConfig();
  await migrate(databaseUrl);
  await seed(databaseUrl);
  app = await createApp(output, () => ({
    send: async (envelope) => {
      envelopes.push(envelope);
      return { statusCode: 200 };
    },
    flush: async () => true,
  }));
  await app.listen(0, "127.0.0.1");
});
afterEach(() => {
  jest.restoreAllMocks();
  lines.length = 0;
  envelopes.length = 0;
  getIsolationScope().clearBreadcrumbs();
});
afterAll(async () => {
  await app?.close();
});

it("assigns a new UUID per attempt and logs only validated fields", async () => {
  const ids = new Set();
  for (const [body, status, count] of [
    [{ answers: [] }, 200, 0],
    [{ answers: [] }, 200, 0],
    [{ answers: "secret" }, 400, undefined],
  ] as const) {
    const response = await http()
      .post("/api/games/next-step?q=secret")
      .set({
        "X-Request-ID": "secret",
        Authorization: "Bearer secret",
        Cookie: "secret",
      })
      .send({ ...body, activityWish: "secret" })
      .expect(status);
    const id = response.headers["x-request-id"];
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    ids.add(id);
    const logs = records(id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      level: "log",
      event: "http.request.completed",
      method: "POST",
      route: "/api/games/next-step",
      category: "games",
      statusCode: status,
      interrupted: false,
      durationMs: expect.any(Number),
    });
    expect(logs[0].answerCount).toBe(count);
  }
  expect(ids.size).toBe(3);
  expect(lines.join("")).not.toContain("secret");
});

it("distinguishes matched, unmatched and unresolved routes", async () => {
  const missing = await http().get("/api/games/activities/secret").expect(404);
  const unmatched = await http().get("/api/secret").expect(404);
  const malformed = await http()
    .post("/api/movies/next-step")
    .type("json")
    .send("{secret")
    .expect(400);
  for (const [response, route, category] of [
    [missing, "/api/games/activities/:slug", "games"],
    [unmatched, "unmatched", undefined],
    [malformed, "unresolved", undefined],
  ] as const) {
    const logs = records(response.headers["x-request-id"]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      route,
      statusCode: response.status,
      level: "log",
    });
    expect(logs[0].category).toBe(category);
    expect(logs[0]).not.toHaveProperty("answerCount");
  }
  expect(lines.join("")).not.toContain("secret");
});

const barrier = () => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, wait };
};
const answers = (questions: readonly { id: string }[], count: number) =>
  questions
    .slice(0, count)
    .map(({ id }) => ({ questionId: id, answer: "dontKnow" }));

it("keeps overlapping attempts isolated", async () => {
  const entered = barrier(),
    resume = barrier();
  let now = 0;
  jest.spyOn(performance, "now").mockImplementation(() => now);
  const games = app.get(GamesRepository);
  const links = games.listTagLinks.bind(games);
  jest.spyOn(games, "listTagLinks").mockImplementationOnce(async () => {
    entered.release();
    await resume.wait;
    now = 37;
    return links();
  });
  const pending = http()
    .post("/api/games/next-step")
    .send({ answers: answers(gameQuestions, 2) })
    .expect(200)
    .then((response) => response);
  await entered.wait;
  try {
    now = 12;
    const movies = await http()
      .post("/api/movies/next-step")
      .send({ answers: answers(movieQuestions, 5) })
      .expect(200);
    expect(timings(movies).db).toBe(0);
    expect(records(movies.headers["x-request-id"])).toEqual([
      expect.objectContaining({ category: "movies", answerCount: 5, dbMs: 0 }),
    ]);
  } finally {
    resume.release();
  }
  const result = await pending;
  expect(timings(result).db).toBe(37);
  expect(records(result.headers["x-request-id"])).toEqual([
    expect.objectContaining({ category: "games", answerCount: 2, dbMs: 37 }),
  ]);
});

it("logs a single interruption before headers even if the handler resumes", async () => {
  const entered = barrier(),
    resume = barrier(),
    closed = barrier(),
    released = barrier();
  const server: Server = app.getHttpServer();
  server.once("request", (_, res) => res.once("close", closed.release));
  jest
    .spyOn(app.get(GamesRepository), "findBySlug")
    .mockImplementationOnce(async () => {
      entered.release();
      await resume.wait;
      released.release();
      return null;
    });
  const client = get(`${await app.getUrl()}/api/games/activities/secret`);
  client.on("error", () => {});
  await entered.wait;
  client.destroy();
  await closed.wait;
  resume.release();
  await released.wait;
  await new Promise((resolve) => setImmediate(resolve));
  expect(lines).toHaveLength(1);
  const log = JSON.parse(lines[0]);
  expect(log).toMatchObject({
    event: "http.request.interrupted",
    interrupted: true,
    level: "warn",
    category: "games",
    requestId: expect.any(String),
  });
  expect(log).not.toHaveProperty("statusCode");
});

it("correlates controlled failures without exposing the payload", async () => {
  jest
    .spyOn(app.get(GamesRepository), "listTagLinks")
    .mockRejectedValueOnce(
      Object.assign(
        new TypeError(
          "postgres://secret:secret@host/db\n    at secret (secret.ts:8391023:278133)",
        ),
        { detail: "secret", cause: new Error("secret") },
      ),
    );
  const response = await http()
    .post("/api/games/next-step")
    .send({ answers: [] })
    .expect(500, { statusCode: 500, message: "Internal server error" });
  const logs = records(response.headers["x-request-id"]);
  expect(logs).toHaveLength(2);
  expect(logs[0]).toMatchObject({
    event: "http.request.failed",
    level: "error",
    errorType: "TypeError",
    errorMessage: "Unexpected server error",
    stack: expect.stringMatching(/:\d+:\d+/),
  });
  expect(logs[0].stack).not.toContain("8391023");
  expect(logs.filter((log) => log.event === "http.request.completed")).toEqual([
    expect.objectContaining({
      level: "error",
      statusCode: 500,
      answerCount: 0,
    }),
  ]);
  expect(lines.join("")).not.toContain("secret");
});

function timings(response: request.Response) {
  const header = response.headers["server-timing"];
  expect(header).toBeDefined();
  const metrics: Record<string, number> = {};
  for (const metric of header.split(", ")) {
    expect(metric).toMatch(/^(db|engine|total);dur=\d+(\.\d{1,2})?$/);
    const [name, value] = metric.split(";dur=");
    metrics[name] = Number(value);
  }
  return metrics;
}

describe.each(["games", "movies"])("%s timing", (category) => {
  it.each([
    ["success", 200, ["db", "engine", "total"]],
    ["invalid", 400, ["total"]],
    ["unknown", 400, ["db", "total"]],
    ["repository", 500, ["db", "total"]],
    ["engine", 500, ["db", "engine", "total"]],
  ] as const)("reports stages through %s", async (scenario, status, stages) => {
    if (scenario === "repository") {
      const repository =
        category === "games"
          ? app.get(GamesRepository)
          : app.get(MoviesRepository);
      jest
        .spyOn(repository, "listTagLinks")
        .mockRejectedValueOnce(new Error("secret"));
    }
    if (scenario === "engine")
      jest.spyOn(engine, "getNextStep").mockImplementationOnce(() => {
        throw new Error("secret");
      });
    const answers =
      scenario === "invalid"
        ? null
        : scenario === "unknown"
          ? [{ questionId: "secret", answer: "yes" }]
          : [];
    const response = await http()
      .post(`/api/${category}/next-step`)
      .send({ answers })
      .expect(status);
    const metrics = timings(response);
    expect(Object.keys(metrics)).toEqual(stages);
    const logs = records(response.headers["x-request-id"]);
    expect(logs).toHaveLength(status === 500 ? 2 : 1);
    const terminal = logs.at(-1);
    expect(terminal.category).toBe(category);
    expect(terminal.answerCount).toBe(answers?.length);
    expect(terminal.dbMs).toBe(metrics.db);
    expect(terminal.engineMs).toBe(metrics.engine);
    expect(terminal.durationMs).toBeGreaterThanOrEqual(metrics.total);
    expect(lines.join("")).not.toContain("secret");
  });
});

it("measures overlapping queries as one elapsed interval", async () => {
  let now = 0;
  jest.spyOn(performance, "now").mockImplementation(() => now);
  const started = barrier();
  jest
    .spyOn(app.get(GamesQuestionsRepository), "list")
    .mockImplementationOnce(async () => {
      await started.wait;
      now = 17;
      return [];
    });
  jest
    .spyOn(app.get(GamesRepository), "listTagLinks")
    .mockImplementationOnce(async () => {
      now = 12;
      started.release();
      return [];
    });
  const response = await http()
    .post("/api/games/next-step")
    .send({ answers: [] })
    .expect(200);
  expect(timings(response).db).toBe(17);
});

it("reports only unexpected failures and keeps each envelope isolated", async () => {
  await http().get("/api/secret").expect(404);
  await http().post("/api/games/next-step").send({ answers: null }).expect(400);
  getIsolationScope().addBreadcrumb({ message: "secret" });
  const entered = barrier(),
    resume = barrier();
  jest
    .spyOn(app.get(GamesRepository), "listTagLinks")
    .mockImplementationOnce(async () => {
      entered.release();
      await resume.wait;
      throw new TypeError("secret");
    });
  jest
    .spyOn(app.get(MoviesRepository), "listTagLinks")
    .mockRejectedValueOnce(new Error("secret"));
  const post = (category: string, count: number) =>
    http()
      .post(`/api/${category}/next-step?q=secret`)
      .set({ Cookie: "secret", Authorization: "secret" })
      .send({
        answers: answers(
          category === "games" ? gameQuestions : movieQuestions,
          count,
        ),
        activityWish: "secret",
      })
      .expect(500)
      .then((response) => response.headers["x-request-id"]);
  const games = post("games", 2);
  await entered.wait;
  const movies = await post("movies", 5).finally(resume.release);
  expect(await games).toBeDefined();
  expect(events()).toHaveLength(2);
  for (const event of events()) expect(event).not.toHaveProperty("breadcrumbs");
  for (const [id, category, answerCount] of [
    [await games, "games", 2],
    [movies, "movies", 5],
  ] as const) {
    const [cause, completion] = records(id);
    expect(events().find((e) => e.tags?.requestId === id)).toMatchObject({
      event_id: cause.eventId,
      environment: completion.environment,
      release: completion.release,
      tags: { category },
      contexts: {
        http: {
          method: "POST",
          route: completion.route,
          statusCode: 500,
          answerCount,
        },
      },
      exception: {
        values: [{ type: cause.errorType, value: cause.errorMessage }],
      },
    });
  }
  expect(JSON.stringify(envelopes)).not.toMatch(/secret|dontKnow|activityWish/);
});
