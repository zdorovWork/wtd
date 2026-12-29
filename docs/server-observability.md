# Following a next-step request in wtd-server

Use one HTTP attempt as the unit of investigation. Start with the response header in DevTools, follow its ID into the server logs and, for an unexpected exception, open the corresponding Sentry event. The server recomputes the next step from the submitted answers. It stores no session history.

## Run safely

Use Node 24 and pnpm. From the repository root, run the following against a local database. Copy the example only if the server has no .env file. Check that DATABASE_URL points to local Postgres before migrations, seeding or tests.

```powershell
docker compose up -d
if (!(Test-Path apps/server/.env)) { Copy-Item apps/server/.env.example apps/server/.env }
pnpm --filter @wtd/server migrate
pnpm --filter @wtd/server seed
pnpm --filter @wtd/server dev
```

Leave SENTRY_DSN and all build settings unset. To opt into real local reporting, use a separate development project DSN and synthetic inputs. Local builds skip uploads. Use another terminal for a first question and a DTO error.

```powershell
curl.exe -i -H 'Content-Type: application/json' -d '{"answers":[]}' http://localhost:3001/api/games/next-step
curl.exe -i -H 'Content-Type: application/json' -d '{"answers":null}' http://localhost:3001/api/movies/next-step
```

Expect 200 with a question, then 400. Compare X-Request-ID and Server-Timing. Repeating either command generates another UUID. For the browser flow, run pnpm dev from the root and inspect the next-step POST in Network.

## Lifecycle

[bootstrap](../apps/server/src/main.ts) creates the shared RequestContext and AppLogger. [initializeApp](../apps/server/src/create-app.ts) installs the middleware and global filter. The Jest helper createApp uses the same initialization with replaceable output and transport.

```mermaid
flowchart TD
  A[RequestLogging.handle] --> B[UUID, header and AsyncLocalStorage.run]
  B --> C[RequestInterceptor.intercept]
  C --> D[ValidatedBody then AnswerCountPipe]
  D --> E[computeNextStep]
  E --> F[measureDatabase around Promise.all]
  F --> G[presentNextStep checks question IDs]
  G --> H[measureEngine around getNextStep]
  H --> I[Map response and fetch recommended activities if needed]
  D -->|invalid| J[HttpExceptionFilter.catch]
  F -->|failure| J
  G -->|unknown ID| J
  H -->|failure| J
  J -->|unexpected| K[AppLogger.failure and Sentry if enabled]
  K --> L[BaseExceptionFilter.catch]
  J -->|expected| L
  L --> M[writeHead adds Server-Timing]
  I --> M
  M --> N[finish or premature close]
  B -. early disconnect .-> N
  N --> O[AppLogger.terminal once]
```

[RequestLogging.handle](../apps/server/src/observability/request-logging.ts) starts performance.now(), generates crypto.randomUUID() and ignores incoming IDs. [RequestContext](../apps/server/src/observability/request-context.ts) gives each asynchronous call chain its own attempt. Only the ID, start time, category, count and stage durations belong there. The completion callbacks explicitly re-enter that same attempt. A guard makes the first finish or close win. A premature close produces http.request.interrupted and can lack statusCode.

Two overlapping games and movies calls can finish in reverse order. Retry, Undo and parallel server-side calls each get a fresh ID whenever they reach Nest. If the response is lost, the caller may never learn the ID. Use the approximate UTC window and route to find candidates. A failure upstream of Nest may leave no server record.

## Walkthrough 1 — a first question

1. The games controller declares RequestCategory("games") and NextStepTiming. [RequestInterceptor](../apps/server/src/observability/observability.module.ts) reads this trusted metadata and installs prepareServerTiming on the response. The DTO class is supplied explicitly because the deployment bundle omits decorator metadata. Once validation succeeds, AnswerCountPipe records zero for the empty array.
2. [GamesService.computeNextStep](../apps/server/src/activities/games/games.service.ts) waits for GamesQuestionsRepository.list and GamesRepository.listTagLinks together. [MoviesService](../apps/server/src/activities/movies/movies.service.ts) uses the equivalent movies repositories. If two reads start together and finish after 12 and 17 ms, the wait is about 17 ms including pool and driver overhead. Adding them would count the overlap twice.
3. [presentNextStep](../apps/server/src/session/present-next-step.ts) checks question IDs and times only getNextStep. A question goes straight back. For a nonempty recommendation, findBySlugs and mapping happen after the engine and outside the parallel database measurement.
4. [prepareServerTiming](../apps/server/src/observability/server-timing.ts) adds the header at writeHead. The local walkthrough returned `db;dur=30.53, engine;dur=0.92, total;dur=54.37`. Total spans middleware entry through header preparation, including validation and serialization. The completion log measures durationMs until finish or close. Neither metric measures the browser round trip.

The corresponding completion line is expanded below for readability. The invalid movies request returned only `total;dur=2.47` and had a different UUID.

```json
{
  "level": "log",
  "time": "2026-12-29T09:50:28.345Z",
  "service": "wtd-server",
  "environment": "local",
  "release": "local",
  "requestId": "5f41721c-ffe0-4206-9018-f7262279f978",
  "category": "games",
  "answerCount": 0,
  "event": "http.request.completed",
  "msg": "HTTP request completed",
  "method": "POST",
  "route": "/api/games/next-step",
  "statusCode": 200,
  "durationMs": 56.33,
  "interrupted": false,
  "dbMs": 30.53,
  "engineMs": 0.92
}
```

## Walkthrough 2 — a repository exception

In the [HTTP tests](../apps/server/test/observability.e2e-spec.ts), listTagLinks rejects with an unexpected error. The database timer closes in finally when Promise.all rejects. The other read can still be running. The engine never starts.

[HttpExceptionFilter.catch](../apps/server/src/observability/http-exception.filter.ts) maps the error to 500. AppLogger.failure writes http.request.failed with a safe type, generic message, coordinates and, when enabled, eventId. The filter awaits a bounded SDK flush before replying, so reporting can add time to total. Nest returns the usual 500 body with message "Internal server error". The terminal http.request.completed record has the same requestId, statusCode 500 and dbMs. Two log lines describe one failed attempt. Only the cause produces an event.

| Matched next-step path                                      | Status | Server-Timing     | Sentry         |
| ----------------------------------------------------------- | ------ | ----------------- | -------------- |
| Question or recommendation                                  | 200    | db, engine, total | None           |
| Invalid DTO                                                 | 400    | total             | None           |
| Unknown question ID                                         | 400    | db, total         | None           |
| Recognized temporary database failure during parallel reads | 503    | db, total         | None           |
| Unexpected parallel read failure                            | 500    | db, total         | One if enabled |
| Unexpected engine failure                                   | 500    | db, engine, total | One if enabled |

A missing activity or unmatched path returns 404 with a completion record only. The route is a template such as /api/games/activities/:slug, or unmatched for an unknown path. Malformed JSON can fail before the interceptor runs, leaving unresolved, no category and no timing header. A DTO error has no answerCount. An unknown question ID passes DTO validation and has a count.

## Reading logs and events

[AppLogger](../apps/server/src/observability/app-logger.ts) emits flat UTC JSON. LOG_LEVEL sets the minimum severity. The default is debug locally and log on develop and Production. All other Preview deployments (Stage) ignore LOG_LEVEL and emit only error and fatal. verbose and debug are diagnostics, log covers normal completions and expected 4xx, warn covers interruptions, 429 and degradation, error covers unexpected failures and completed 5xx, and fatal means the process cannot continue. Error and fatal go to stderr, the rest to stdout. Raising the threshold can hide routine completions. There is no sampling of completions or eligible errors.

[safeCause](../apps/server/src/observability/safe-cause.ts) keeps known filenames or a frame placeholder and numeric positions. The original error message, driver details, paths and arbitrary stack text stay out. [createReporter](../apps/server/src/observability/sentry.ts) uses an explicit SDK client with no automatic integrations. It disables sensitive data collection and breadcrumbs, constructs an exception from sanitized fields and applies a final beforeSend allowlist. No answers, Activity wish text, bodies, raw URLs, query values, cookies, authorization or credentials belong in diagnostics. No tracing, replay or browser SDK is involved.

1. Copy X-Request-ID from the specific Network response. Search the server service logs in the same Vercel deployment for the exact UUID. Compare route, category, statusCode and stage timings.
2. For an unexpected error, search the wtd-server Sentry project with `requestId:<uuid>`. Inspect the individual event, since multiple attempts can be grouped together. Match event_id to eventId, check the category tag and compare contexts.http fields method, route, statusCode and answerCount where available. Startup failures and idle pool errors use eventId alone.
3. Match environment and release to the log and deployed Git SHA. Open the mapped TypeScript location at that revision. The Debug ID ties the compiled frame to its private map. A release SHA identifies the source revision even when the branch has moved.

## Deployment and troubleshooting

| Setting                    | Where and why                                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| SENTRY_DSN                 | Server project DSN for event delivery, also checked at build time. Omit locally for offline use.                                  |
| SENTRY_ORG, SENTRY_PROJECT | Build organization and project slugs. Use wtd-server for the project.                                                             |
| SENTRY_AUTH_TOKEN          | Store the Sentry org:ci token as a Vercel project secret for Production and the develop Preview only.                             |
| VERCEL_ENV                 | Production enables Sentry. Preview also requires the develop branch.                                                              |
| VERCEL_GIT_COMMIT_REF      | Only the exact develop branch enables Sentry on Preview. Other or missing refs skip event delivery and source maps.               |
| VERCEL_GIT_COMMIT_SHA      | Full 40-character Git SHA for the build and runtime. Missing or invalid deployed values produce an unknown release and a warning. |

Scope all four Sentry variables to Production and the develop Preview only. [Vercel Services](https://vercel.com/docs/services) share project variables across services at build time and runtime. Only the server build needs the upload token. Keep it out of browser bundles, public variables, API responses, files and logs.

[vercel.json](../vercel.json) runs migrate, seed and bundle. [bundle.mjs](../apps/server/scripts/bundle.mjs) builds src/main.ts into dist/server.js. The esbuild plugin prepares an external map for private upload. The build compares its Debug ID with the injected code, copies only JavaScript to src/server.js on Vercel and checks byte equality. Cleanup removes dist/server.js.map even on failure. An upload or configuration failure blocks the develop Preview and warns on Production. A corrupted JavaScript copy fails either build.

- Missing event? Check for an expected status, DSN, correct project, environment, time window and transport availability. An event ID is assigned before delivery. A timeout or network failure can still lose the event.
- Compiled line only? Check the deployment build warning, upload permission, project slug and Debug ID. Compare the SHA before reading a local file. Keep maps private.
- Slow response with small db and engine values? Look at total and durationMs. Validation, the final activity lookup, mapping, serialization and error reporting are outside the named stages.
- To repeat local verification, run pnpm check, pnpm test, pnpm build and pnpm --filter @wtd/server test:bundle. The last command also tests rejection against a local HTTP server and resolves a copied bundle frame back to the source. It requires no Sentry account.

## Local verification on 2026-12-29

The integrated workspace passed pnpm check and pnpm build on Node 24.22.3. pnpm test passed 19 client tests, 186 server unit tests and 47 server end-to-end tests against local PostgreSQL. The two curl examples above were exercised against the running Nest app on a temporary port.

The bundle suite passed six HTTP checks across both categories and one upload-policy test. A loopback endpoint returned 403 to the real build plugin. Stage skipped uploads and emitted only error and fatal with no Sentry event even with a DSN configured. The develop Preview stopped, Production warned and continued, and neither left the bundle map on disk. Running the copied Production artifact without DATABASE_URL produced a single startup event. Its Debug ID matched the upload map and its generated position resolved to the throw in src/config.ts. These checks used local receivers. The Vercel project lists all four Sentry variables for Production and the develop Preview only. Hosted upload, runtime behavior and Sentry symbolication remain unverified.
