# wtd server

NestJS (default Express adapter), TypeScript, Jest. Postgres through `pg` with hand-written SQL. No ORM.

## Run

1. Start Postgres: `docker compose up` from the repo root.
2. Copy `.env.example` to `.env` (`DATABASE_URL`, `PORT=3001`).
3. Apply schema and catalogue: `pnpm migrate` then `pnpm seed` (from `apps/server`, or `pnpm --filter @wtd/server migrate` from the root).
4. `pnpm dev` from the repo root starts the client and this server together. The client reads `SERVER_URL` and rewrites `/api/*` to this process.

`pnpm dev` loads `.env` with Node `--env-file`. Migrate, seed, and tests use `--env-file-if-exists` so CI can pass `DATABASE_URL` without a file. The process throws at startup when `DATABASE_URL` is missing.

After pulling `develop`, migrate and seed before opening the app. `Failed to load categories` or a 500 from `GET /api/categories` after a pull is schema drift: migrate and seed.

## Postgres pool and shutdown

All five settings are optional. Only missing settings use defaults. Each supplied value must consist of decimal digits and be between 1 and 2147483647 inclusive. Empty values, signs, fractions and unit suffixes fail startup.

| Setting                    |    Default | Purpose                                                               |
| -------------------------- | ---------: | --------------------------------------------------------------------- |
| `PG_POOL_MAX`              | 10 clients | Maximum simultaneous connections per server process                   |
| `PG_IDLE_TIMEOUT_MS`       |   30000 ms | Reuse idle clients between answers, then release them                 |
| `PG_CONNECTION_TIMEOUT_MS` |    3000 ms | Limit waiting for a free client or opening a connection               |
| `PG_STATEMENT_TIMEOUT_MS`  |    5000 ms | Let Postgres cancel a slow statement, including time waiting on locks |
| `SHUTDOWN_TIMEOUT_MS`      |   20000 ms | Give HTTP requests and pool closure one shared budget                 |

The pool uses the validated `PG_STATEMENT_TIMEOUT_MS` value (or its default) even if `DATABASE_URL` contains `statement_timeout`.

A next-step request reads questions and tag links in parallel. Five concurrent requests can occupy all ten clients. A recommendation then needs a final activity lookup. When sizing the pool, reserve connections for administration and other workloads, then divide the remaining capacity by the peak number of processes, including overlapping deployments.

On `SIGTERM` or `SIGINT` (Ctrl+C), Nest starts the deadline and stops accepting new connections. Accepted requests can still query Postgres while HTTP drains. The server then closes the pool once and cancels the deadline. If either phase stalls until the timer fires, the server logs an error and exits with code 1. A blocked event loop can delay that timer.

Two estimated stages of 3 seconds for acquisition plus 5 seconds for SQL leave 4 seconds for cleanup. Network delays, application work and scheduling can add time, so this estimate cannot guarantee end-to-end HTTP latency. On the future VPS, set Docker's stop grace period longer than the internal budget so Docker does not kill the process mid-drain. Verify real SIGTERM delivery and completion order there. Keep the current Vercel deployment and database URL unchanged.

Recognized temporary database failures return 503. Retry with a fresh request after recovery. Acquisition warnings include total, idle and waiting client counts. Check contention before raising the pool limit. Statement warnings point to slow or blocked SQL. An idle disconnect logs an error and leaves the process available for fresh connections.


## Layers

Every feature module has a controller, a service, and repositories, even while the service only passes data through:

- Controller: HTTP only. Reads params and body, sets the status code, calls one service method.
- Service: use cases and rules. Maps repository rows to domain types and throws Nest exceptions (`NotFoundException`, `BadRequestException`) instead of returning `null`.
- Repository: hand-written SQL. Returns `T*Row` types with column names as in the database.

Inject with an explicit `@Inject(Class)`: `pnpm dev` runs through `tsx` (esbuild), which emits no decorator metadata, so type-only constructor injection resolves to `undefined`.

## HTTP validation

Use `@ValidatedBody(NextStepBodyDto) body: NextStepBodyDto` with the appropriate runtime DTO class for each request body. Import `ValidatedBody` from `src/common/decorators/validated-body.decorator.ts`. Biome forbids importing `Body` directly in controllers.

tsx and the Vercel esbuild bundle omit `design:paramtypes`. The decorator supplies the expected type explicitly and applies transformation and whitelisting once. Keep validation local to the parameter. Use explicit pipes for query and path parameters when validation or conversion is needed.

## Engine

Stop rules and next-step kinds live in `src/engine/recommendation.ts` (`getNextStep`: `CLEAR_LEADER_COUNT`, `QUESTION_LIMIT`, leftover leaders vs `activityWish`). HTTP shape is `src/session/present-next-step.ts`.

## Migrate

Plain-SQL files in `migrations/`, run by `node-pg-migrate` via `src/migrate.ts`.

```
pnpm migrate
```

## Seed

Idempotent. Safe to run more than once; it upserts the current categories, tags, games, and movies.

```
pnpm seed
```

On Vercel the server service build command runs migrate then seed against that deployment's Neon branch.

## Test

Jest. Unit specs live next to the code (`*.spec.ts`). e2e specs in `test/` hit the HTTP API against a real Postgres.

`DATABASE_URL` must point at a running Postgres (Docker Compose locally; the service container in CI). e2e applies migrations and the seed before asserting.

```
pnpm test
```

Run `pnpm --filter @wtd/server test:bundle` separately against seeded PostgreSQL. It builds and starts the Vercel bundle on a temporary port and checks both next-step routes. CI runs it after `pnpm build`.
