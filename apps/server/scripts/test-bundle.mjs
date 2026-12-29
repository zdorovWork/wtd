import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { after, before, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

async function freePort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

let baseUrl;
let child;

after(async () => {
  if (child?.kill("SIGKILL")) await once(child, "exit");
});

before(async () => {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}/api`;
  child = spawn(process.execPath, ["dist/server.js"], {
    env: { ...process.env, PORT: String(port) },
    stdio: "inherit",
  });

  const timeout = AbortSignal.timeout(15000);
  while (!timeout.aborted) {
    assert.equal(child.exitCode, null, "Bundle exited during startup");
    try {
      await fetch(baseUrl, { method: "HEAD", signal: timeout });
      return;
    } catch (error) {
      if (error.cause?.code !== "ECONNREFUSED") throw error;
      await delay(100);
    }
  }
  assert.fail("Bundle did not start within 15 seconds");
});

for (const category of ["games", "movies"]) {
  describe(category, () => {
    async function post(body, status) {
      const response = await fetch(`${baseUrl}/${category}/next-step`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      assert.ok(response.headers.get("x-request-id"));
      const timing = response.headers.get("server-timing");
      assert.match(timing, /total;dur=\d+/);
      assert.equal(
        timing.includes("db;dur="),
        status === 200 || result.message === "Unknown question id",
      );
      assert.equal(timing.includes("engine;dur="), status === 200);
      return result;
    }

    it("returns DTO errors before catalogue validation", async () => {
      for (const body of [
        { answers: "bad" },
        { answers: [{ questionId: "unknown", answer: "bad" }] },
        { answers: [], rejectedAtCount: null },
      ]) {
        const error = await post(body, 400);
        assert.equal(error.statusCode, 400);
        assert.equal(error.error, "Bad Request");
        assert.ok(Array.isArray(error.message));
      }
    });

    it("asks the first question and accepts its answer", async () => {
      const first = await post({ answers: [] }, 200);
      assert.equal(first.kind, "question");
      await post(
        { answers: [{ questionId: first.question.id, answer: "yes" }] },
        200,
      );
    });

    it("reports unknown question IDs separately", async () => {
      const error = await post(
        { answers: [{ questionId: "unknown", answer: "yes" }] },
        400,
      );
      assert.equal(error.message, "Unknown question id");
    });
  });
}
