import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { SourceMap } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { bundle } from "./bundle.mjs";

test("develop uploads maps without managing a Sentry release on Vercel", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "wtd-"));
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.url);
    res.setHeader("Content-Type", "application/json");
    if (req.url.endsWith("/chunk-upload/")) {
      res.end(
        JSON.stringify({
          url: `${host}chunks/`,
          chunkSize: 8388608,
          chunksPerRequest: 64,
          maxRequestSize: 33554432,
          maxFileSize: 0,
          concurrency: 1,
          hashAlgorithm: "sha1",
          compression: ["gzip"],
          accept: ["artifact_bundles", "artifact_bundles_v2"],
        }),
      );
    } else if (req.url.endsWith("/artifactbundle/assemble/")) {
      res.end(JSON.stringify({ state: "ok", missingChunks: [] }));
    } else {
      res.writeHead(404);
      res.end('{"detail":"Not found"}');
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const host = `http://127.0.0.1:${server.address().port}/`;
  const previous = process.env;
  try {
    // The plugin detects Vercel from process.env independently of bundle's arguments.
    process.env = {
      ...previous,
      VERCEL: "1",
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "develop",
      VERCEL_GIT_COMMIT_SHA: "a".repeat(40),
    };
    const copy = path.join(dir, "server.js");
    const debugId = await bundle(
      {
        ...process.env,
        SENTRY_ORG: "demo",
        SENTRY_PROJECT: "wtd-server",
        SENTRY_DSN: `http://public@127.0.0.1:${server.address().port}/1`,
        SENTRY_AUTH_TOKEN: "fake-token",
        SENTRY_URL: host,
      },
      copy,
    );
    assert.ok(
      requests.some((url) => url.endsWith("/artifactbundle/assemble/")),
    );
    assert.ok(!requests.some((url) => url.includes("/releases/")));
    assert.ok(debugId && (await readFile(copy, "utf8")).includes(debugId));
    assert.deepEqual(await readdir(dir), ["server.js"]);
  } finally {
    process.env = previous;
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("Stage skips Sentry, rejected uploads block develop and warn on Production", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "wtd-"));
  let uploads = 0;
  let map;
  const events = [];
  const server = createServer(async (req, res) => {
    if (req.url.includes("/envelope/")) {
      const parts = [];
      for await (const chunk of req) parts.push(chunk);
      const body = Buffer.concat(parts);
      events.push(
        JSON.parse(
          (req.headers["content-encoding"] === "gzip" ? gunzipSync(body) : body)
            .toString()
            .split("\n")[2],
        ),
      );
      res.end("{}");
    } else {
      uploads++;
      map = new SourceMap(
        JSON.parse(await readFile("dist/server.js.map", "utf8")),
      );
      res.writeHead(403);
      res.end("{}");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const host = `127.0.0.1:${server.address().port}`;
  try {
    const env = {
      VERCEL: "1",
      VERCEL_GIT_COMMIT_SHA: "a".repeat(40),
      SENTRY_ORG: "demo",
      SENTRY_PROJECT: "wtd-server",
      SENTRY_DSN: `http://public@${host}/1`,
      SENTRY_AUTH_TOKEN: "fake-token",
      SENTRY_URL: `http://${host}/`,
    };
    const copy = path.join(dir, "server.js");
    const stage = {
      ...env,
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/example",
    };
    assert.equal(await bundle(stage, copy), undefined);
    assert.equal(uploads, 0);
    const stageChild = spawn(process.execPath, [copy], {
      env: { ...stage, LOG_LEVEL: "debug", DATABASE_URL: "" },
      timeout: 15000,
    });
    let output = "";
    stageChild.stdout.on("data", (data) => {
      output += data;
    });
    stageChild.stderr.on("data", (data) => {
      output += data;
    });
    assert.equal((await once(stageChild, "close"))[0], 1);
    const levels = output
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line).level);
    assert.ok(levels.includes("fatal"));
    assert.ok(levels.every((level) => level === "error" || level === "fatal"));
    assert.equal(events.length, 0);
    await rm(copy);
    await assert.rejects(
      bundle({ ...stage, VERCEL_GIT_COMMIT_REF: "develop" }, copy),
      /Sentry upload failed/,
    );
    assert.deepEqual(await readdir(dir), []);
    assert.ok(!(await readdir("dist")).includes("server.js.map"));
    const warn = t.mock.method(console, "warn", () => {});
    const debugId = await bundle({ ...env, VERCEL_ENV: "production" }, copy);
    assert.ok(
      warn.mock.calls.some((call) =>
        call.arguments[0].includes("Sentry upload failed"),
      ),
    );
    assert.deepEqual(await readdir(dir), ["server.js"]);
    assert.ok(!(await readdir("dist")).includes("server.js.map"));
    const code = await readFile(copy, "utf8");
    assert.equal(code, await readFile("dist/server.js", "utf8"));
    assert.doesNotMatch(code, /fake-token|^\/\/# sourceMappingURL=/m);
    assert.ok(uploads >= 2);
    const child = spawn(process.execPath, [copy], {
      env: {
        SENTRY_DSN: env.SENTRY_DSN,
        VERCEL_GIT_COMMIT_SHA: env.VERCEL_GIT_COMMIT_SHA,
        VERCEL_ENV: "production",
        DATABASE_URL: "",
      },
      timeout: 15000,
    });
    let stderr = "";
    child.stderr.on("data", (data) => {
      stderr += data;
    });
    child.stdout.resume();
    const [exit] = await once(child, "exit");
    assert.equal(exit, 1, stderr);
    assert.equal(events.length, 1, stderr);
    const [event] = events;
    assert.equal(event.release, env.VERCEL_GIT_COMMIT_SHA);
    assert.equal(event.environment, "production");
    assert.ok(stderr.includes(event.event_id));
    assert.ok(!JSON.stringify(event).includes("requestId"));
    assert.ok(debugId);
    assert.equal(event.debug_meta?.images[0].debug_id, debugId);
    assert.equal(event.debug_meta.images[0].code_file, "server.js");
    const frame = event.exception.values[0].stacktrace.frames.at(-1);
    assert.equal(frame.filename, "server.js");
    const origin = map.findEntry(frame.lineno - 1, frame.colno - 1);
    assert.match(origin.originalSource, /src\/config.ts$/);
    const source = await readFile("src/config.ts", "utf8");
    assert.match(
      source.split("\n")[origin.originalLine],
      /DATABASE_URL is missing/,
    );
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
