import { copyFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sentryEsbuildPlugin } from "@sentry/esbuild-plugin";
import * as esbuild from "esbuild";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundlePath = path.join(root, "dist/server.js");

export async function bundle(
  env,
  destination = path.join(root, "src/server.js"),
) {
  const develop =
    env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "develop";
  const uploadMaps = develop || env.VERCEL_ENV === "production";
  const {
    SENTRY_AUTH_TOKEN: authToken,
    SENTRY_ORG: org,
    SENTRY_PROJECT: project,
    VERCEL_GIT_COMMIT_SHA: sha,
  } = env;
  const configured = Boolean(
    authToken &&
      org &&
      project &&
      env.SENTRY_DSN &&
      /^[a-f0-9]{40}$/i.test(sha ?? ""),
  );
  let uploadFailed = false;
  let debugId;
  const mapPath = `${bundlePath}.map`;
  try {
    await esbuild.build({
      sourcemap: uploadMaps ? "external" : false,
      plugins: uploadMaps
        ? [
            sentryEsbuildPlugin({
              authToken,
              org,
              project,
              url: env.SENTRY_URL,
              silent: true,
              telemetry: false,
              release: {
                name: sha,
                create: false,
                finalize: false,
                inject: false,
                // Vercel detection otherwise enables release operations even with create disabled.
                deploy: false,
                setCommits: false,
              },
              sourcemaps: {
                upload: configured,
                delete: false,
                rewriteSources(source, map) {
                  if (source.endsWith("src/main.ts")) debugId = map.debug_id;
                  return source;
                },
              },
              errorHandler: () => {
                uploadFailed = true;
              },
            }),
          ]
        : [],
      absWorkingDir: root,
      entryPoints: ["src/main.ts"],
      bundle: true,
      platform: "node",
      target: "node24",
      format: "cjs",
      outfile: "dist/server.js",
      keepNames: true,
      packages: "bundle",
      external: [
        "pg-native",
        "@nestjs/microservices",
        "@nestjs/microservices/microservices-module",
        "@nestjs/websockets",
        "@nestjs/websockets/socket-module",
      ],
    });

    if (uploadMaps) {
      const code = await readFile(bundlePath, "utf8");
      let message;
      if (!configured)
        message = "Sentry configuration incomplete or Git SHA invalid";
      else if (uploadFailed) message = "Sentry upload failed";
      else if (!debugId) message = "Sentry source map Debug ID missing";
      else if (!code.includes(`sentry-dbid-${debugId}`))
        message = "Sentry Debug ID mismatch between bundle and source map";
      if (message) {
        if (develop) throw new Error(message);
        console.warn(message);
      }
    }
    if (env.VERCEL) {
      await copyFile(bundlePath, destination);
      if (!(await readFile(bundlePath)).equals(await readFile(destination)))
        throw new Error("Deployment bundle differs from build output");
    }
    return debugId;
  } finally {
    await rm(mapPath, { force: true });
  }
}
if (import.meta.main) await bundle(process.env);
