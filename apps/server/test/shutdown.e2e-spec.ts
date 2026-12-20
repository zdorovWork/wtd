import type { Server } from "node:http";
import { setImmediate } from "node:timers/promises";
import request from "supertest";
import { gameQuestions } from "../src/catalogue/game-questions";
import { loadConfig } from "../src/config";
import { createApp } from "../src/create-app";
import { migrate } from "../src/migrate";
import { seed } from "../src/seed";
import { holdRead } from "./hold-read";

it("finishes the accepted recommendation after the HTTP listener stops", async () => {
  const { databaseUrl } = loadConfig();
  await migrate(databaseUrl);
  await seed(databaseUrl);
  const app = await createApp();
  let closing: Promise<void> | undefined;
  try {
    const server: Server = await app.listen(0, "127.0.0.1");
    const answers = gameQuestions.slice(0, 15).map(({ id }) => ({
      questionId: id,
      answer: "dontKnow",
    }));
    const recommend = () =>
      request(server).post("/api/games/next-step").send({ answers });
    const expected = await recommend().expect(200);
    expect(expected.body.kind).toBe("recommendation");
    expect(expected.body.activities).toHaveLength(5);

    const lock = await holdRead(databaseUrl, "games_questions");
    const closeDuringRead = async () => {
      try {
        await lock.waitForReader();
        closing = app.close();
        const deadline = Date.now() + 2000;
        while (server.listening && Date.now() < deadline) await setImmediate();
        expect(server.listening).toBe(false);
      } finally {
        await lock.release();
      }
    };
    const [result] = await Promise.all([recommend(), closeDuringRead()]);
    expect(result.status).toBe(200);
    expect(result.body).toEqual(expected.body);
  } finally {
    await (closing ?? app.close());
  }
}, 15000);
