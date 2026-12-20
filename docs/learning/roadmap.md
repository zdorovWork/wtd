# Learning roadmap

The developer is a frontend engineer moving to a T-shaped profile: frontend stays the vertical bar, and the horizontal bar is the level needed to ship and operate a full-stack application alone. wtd is the only learning vehicle: every topic is learned through a wtd issue, never through a separate course or practice project.

The roadmap is finished when the exit criteria below hold, not when a date passes. There is no deadline: when a phase runs long, the timeline stretches and the scope stays.

## Exit criteria

- Explain the full request path of wtd (browser, DNS, Nginx, Next.js, Nest, `pg` pool, Postgres) and where each kind of failure surfaces.
- Ship a schema change through migrations to staging and production without losing data.
- Restore production from a backup on a clean machine.
- Trace a production error from Sentry and the logs to the line that caused it.
- Write an authenticated write endpoint from scratch: validation, rate limit, authorization, e2e test.
- Run a background job with retries and explain its delivery guarantees.
- Say for every deferred technology below what would make wtd adopt it.

## Rules

- **Admission**: a technology enters the roadmap only when it solves a concrete wtd problem, recorded in an ADR. Wanting to learn it is a reason to look for such a problem, not to add it.
- **Mastery**: a topic is closed when the code is written by the developer (the agent only reviews), the developer passes a 10-minute grill on the topic without hints, and the decisions are written down in an ADR (architectural) or the PR body (everything else).
- **Theory**: one primary source per topic, read for the task at hand.
- **Issues**: each milestone is a GitHub issue labelled `learning` with a product goal, a learning goal, mastery criteria, and theory links. Issues are created at the start of each phase, so the backlog does not go stale.
- **Retro**: 30 minutes at the end of each phase to compare hours with the estimate and adjust the next phases and the deferred list.
- **Dependencies**: every library below is proposed and approved at the time of its task (`AGENTS.md`).

## How to work through it

The agent is a mentor on `learning` issues: it explains, reviews, and grills, and never writes the code.

### Pick the next issue

Take the first open sub-issue of the current phase's map with no open blockers (GitHub shows them under **Blocked by**):

```
gh issue list --label learning --state open
```

Assign it to yourself, then create `feature/WTD-<n>-<slug>` from `develop` (`docs/agents/delivery-flow.md`).

### Per issue

1. **Theory**: read the sources listed in the issue. Ask the agent about anything unclear, without asking for code.
2. **Plan**: write your approach in a few lines and run `/grilling` on it ("grill my plan for #<n>"). Start coding only after the grill settles the design.
3. **Build**: write the code yourself. For code with logic, follow `/tdd` as a discipline: you write each failing test and the code that makes it pass. When something breaks and you are stuck, run `/diagnosing-bugs`: the agent finds and explains the cause, you write the fix.
4. **Review**: run `pnpm check`, `pnpm test`, `pnpm build`, then `/code-review` against `develop`. Fix the findings yourself.
5. **Mastery grill**: run `/grilling` with "10-minute grill on <topic> from #<n>, no hints". Repeat the step after rereading the theory if an answer falls apart.
6. **Write it down**: an architectural decision goes into an ADR through `/domain-modeling`, everything else into the PR body.
7. **Deliver**: ask the agent to commit, push, and open the PR (`/pr` writes the body). Tick the issue's mastery checklist, then merge.

### At the end of a phase

1. Retro: compare hours with the estimate, update this file (phases, deferred list) if the plan changed.
2. Run `/grilling` on the next phase to settle its scope, then ask the agent to create its map and issues the way #46 was created.

## Phases

Hours are estimates for planning, about 200 in total at 7–8 hours a week.

### 0. Understand the current server (~15 h)

- Rewrite the categories module by hand: module, controller, DI, DTO with `ValidationPipe`, repository on `pg`, one e2e spec.
- Profile the next-step queries with `EXPLAIN ANALYZE` and decide on indexes.
- Configure the `pg` pool (size, timeouts) and graceful shutdown.
- Theory: NestJS docs (Fundamentals), Postgres docs (Tutorial, Indexes), _Designing Data-Intensive Applications_ ch. 1–2.

### 1. Measure and cache the first question (~8 h)

- Structured logs (`pino`) with a request id, `Server-Timing`, Sentry on client and server.
- Measure where the wait for the first question of a session goes, then cache the first step with `use cache` tagged by category and revalidate the tag after the seed.
- Theory: Next.js docs in `node_modules/next/dist/docs/` (caching).

### 2. Move to a VPS and launch (~45 h)

- Production images: multi-stage builds, non-root user, Next.js `standalone` output.
- Docker Compose in production: `nginx`, `client`, `server`, `postgres`.
- VPS hardening: SSH keys only, no root login, `ufw`, unattended security upgrades.
- Nginx: TLS with certbot, `/api/*` to Nest and the rest to Next.js, `upstream` keepalive, `limit_req` and `limit_conn`, long cache for `/_next/static/*`, security headers, body size and timeouts. CSP stays in Next.js.
- CI/CD: images to GHCR, deploy over SSH, migrations on deploy, `develop` to staging, `main` to production.
- Backups: daily `pg_dump` to S3-compatible storage, first restore drill.
- Operations: health endpoint, uptime check with Telegram alerts, log rotation, Cloudflare DNS only (no proxy).
- New ADR superseding `0007-server-on-vercel-services-with-neon.md`.
- **Milestone: public launch.**
- Theory: Nginx docs (`ngx_http_limit_req_module`, `ngx_http_upstream_module`), Docker docs (multi-stage builds), OWASP Cheat Sheets (Docker Security, Transport Layer Security).

### 3. Recommendation feedback (~20 h)

- The person rates a recommendation: a table with constraints, a `POST` endpoint, validation, idempotency.
- `@nestjs/throttler` behind Nginx with `trust proxy`, covered by an e2e spec.
- Aggregates that report recommendation quality.
- Umami in the production Compose.
- Theory: Postgres docs (Constraints, Transactions), _Designing Data-Intensive Applications_ ch. 7.

### 4. Accounts (~35 h)

- Better Auth in Nest on `pg`: Google sign-in and email with password, linked by email.
- Email verification and password reset through Resend or Postmark over `fetch`.
- Password policy: argon2id, at least 8 characters with no composition rules, rate-limited sign-in, one error message for unknown email and wrong password, all sessions revoked on password change.
- Cookies forwarded from Next.js server components to Nest.
- Profile and saved activities: relations and access control.
- Theory: OWASP Cheat Sheets (Authentication, Session Management, Password Storage).

### 5. Activities from an activity description (~40 h)

- The person describes an activity in free text from the profile; wtd stores it and processes it in the background.
- `jobs` table and a worker container claiming jobs with `FOR UPDATE SKIP LOCKED`, retries with backoff, dead letters.
- Ollama on the VPS CPU: the model returns JSON with a name and tags picked only from the category's existing tags, validated by the server. Prompt injection mitigation.
- The created activity is visible only to its author until manually approved into the catalogue.
- `notifications` table and polling for success or failure.
- VPS RAM upgrade for the model.
- ADR for the Postgres queue with the conditions for moving to Redis.
- Theory: Postgres docs (Explicit Locking), Ollama docs (structured outputs), OWASP Top 10 for LLM Applications.

### 6. Real users and buffer (~30 h)

- Iterate on user feedback, run the second restore drill, optimize from logs.
- Retro over the whole roadmap and choose one area to go deep into next.

## Deferred

Revisit when the condition holds:

- **Redis**: the server runs on two or more instances (in-memory rate limits stop working), or jobs need high throughput or schedules.
- **PgBouncer**: two or more server instances, or Postgres runs out of connections.

Not planned: SSE, 2FA, admin panel, GPU, Cloudflare proxy and WAF, Grafana/Loki/Prometheus, Kubernetes, AWS/GCP directly, Terraform, GraphQL, microservices, Kafka/RabbitMQ, ORMs (`0006-postgres-plain-sql-no-orm.md`).

## Issues

Phases 0–2 are tracked in the issues below; later phases get theirs when they start.

Map: #46

- Phase 0: #47 categories module by hand, #48 next-step query plans, #49 `pg` pool and graceful shutdown
- Phase 1: #50 structured logs, request ids, and Sentry; #51 measure and cache the first question
- Phase 2: #52 production images and Compose, #53 VPS hardening, #54 Nginx, #55 deploy pipeline, #56 backups and restore drill, #57 operations and public launch
