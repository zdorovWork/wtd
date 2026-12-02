# wtd server

NestJS (default Express adapter), TypeScript, Jest. Postgres through `pg` with hand-written SQL. No ORM.

## Run

1. Start Postgres: `docker compose up` from the repo root.
2. Copy `.env.example` to `.env` (`DATABASE_URL`, `PORT=3001`).
3. Apply schema and catalogue: `pnpm migrate` then `pnpm seed` (from `apps/server`, or `pnpm --filter @wtd/server migrate` from the root).
4. `pnpm dev` from the repo root starts the client and this server together. The client reads `SERVER_URL` and rewrites `/api/*` to this process.

`pnpm dev` loads `.env` with Node `--env-file`. Migrate, seed, and tests use `--env-file-if-exists` so CI can pass `DATABASE_URL` without a file. The process throws at startup when `DATABASE_URL` is missing.

After pulling `develop`, migrate and seed before opening the app. `Failed to load categories` or a 500 from `GET /api/categories` after a pull is schema drift: migrate and seed.

## Layers

Every feature module has a controller, a service, and repositories, even while the service only passes data through:

- Controller: HTTP only. Reads params and body, sets the status code, calls one service method.
- Service: use cases and rules. Maps repository rows to domain types and throws Nest exceptions (`NotFoundException`, `BadRequestException`) instead of returning `null`.
- Repository: hand-written SQL. Returns `T*Row` types with column names as in the database.

Inject with an explicit `@Inject(Class)`: `pnpm dev` runs through `tsx` (esbuild), which emits no decorator metadata, so type-only constructor injection resolves to `undefined`.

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
