# apps/api

The Atlas Cloud backend. NestJS 12 + better-auth + Prisma 8 (`@dltech/atlas-db`, `packages/db`) over PostgreSQL
(PlanetScale Postgres in deployed tiers, docker locally). First client is the Atlas TUI. Local account metadata,
API keys, ordinary secrets, user settings and MCP configuration stay on the machine. An explicit backup action
copies them to or from the API. Signing in transfers Atlas-native provider OAuth renewal to dedicated
cloud-owned connections. Local sessions and assigned sandboxes retrieve access tokens from that authority.
They never retrieve refresh tokens. Persistent ownership survives signout and outages. A stale local seed is
never a fallback refresher. Model requests still go directly to providers. Cloud MCP OAuth grants are personal
and the API holds them (`src/api/cloud/mcp-oauth`). The API brokers sign-in and refresh. Sandboxes receive
access tokens only. Local TUI sessions keep the loopback flow. Memory is never a synced domain.

Every Atlas-owned client calls the API through tRPC under `/v1/trpc` (`sessions.create`,
`models.list` and the rest of the generated `AppRouter`). Only these routes stay REST: the
GitHub webhook controllers (`POST /v1/github/hooks/:repo`, `POST /v1/github/app/hook`,
`POST /v1/github/app/relayed-hook` (fed by `apps/github-hook-relay`),
`GET /v1/github/app/callback`, `GET /v1/github/oauth/callback`), `GET /v1/health`, the agent's `GET /healthz`, `GET /mcp-oauth/callback`,
the public `GET /v1/mcp-icons/:file` (content-addressed MCP server icons, `src/agent/mcp-icons`),
the public `GET /v1/project-photos/:file` (content-addressed project photos, `src/agent/project-photos`),
`POST /v1/artifacts-host/credential` (fed by `apps/artifacts-host`, shared-secret authenticated),
the MCP OAuth client metadata document `GET /oauth/client-metadata.json` with its logo `GET /oauth/atlas-logo.png`,
and better-auth's `/api/auth/*`.

**The API carries no v1 thread or sandbox lane.** Slice 4c of
`docs/slices/v1-retirement.md` deleted the `threads`, `threadEvents`, `threadTurns`, `sandboxSelf`,
`sandboxes`, `sandboxCheckpoint`, `sandboxRollover`, `podLeases`, `threadSandbox`, `threadPod`,
`threadMessages`, `composerDrafts` and `sandboxConfig` routers with their services, and the Vercel
sandbox provisioning behind them. A sandbox is a session pod: the agent host claims it
(`src/agent`), and the control plane serves it through `platform/sessions`.

**Sandbox storage ends six hours after a session is archived.** Archive parks the pod.
`orphan-sandbox-sweep` (`apps/trigger`) soft-deletes the session rows at
`ARCHIVED_SANDBOX_GRACE_MS` (6 h), measured from `archivedAt`. A sandbox is addressed only by name, so
a name that no unarchived session resolves is unreachable storage. The session rows stay for
analytics. The API also provides identity, remote-control rendezvous, session discovery, backup sync
and PR/CI webhooks.

**`models.list` (tRPC) serves each operator's model list.** `src/api/platform/models/` composes the catalogue from the
operator's accounts. When the operator holds an active OpenAI OAuth connection, the API replaces the static OpenAI list
with the live Codex list (`CodexModelsCatalogue`). The catalogue is cached per user in memory for 300 s and
revalidated with `If-None-Match`. A Codex failure returns the static list plus `liveError`. The code lives in
`@dltech/atlas-models`, and the provider sign-in helpers live in `@dltech/atlas-credentials/provider-oauth`. Session titles
come from `src/agent/naming`, which calls the quick model through the same provider stack as the agent host. The API
imports nothing of the agent host. `src/api/cloud/mcp-oauth` uses the agent's MCP OAuth helpers (`src/agent/mcp-oauth`)
through `src/agent/index.ts`, and the skills API reads built-ins and the catalogue from `@dltech/atlas-plugin-skills`.
`src/api/architecture.spec.ts` enforces that rule.

**Dictation uses the caller's own AI Gateway key.** `src/api/cloud/dictation` reads the user's active gateway
account through `gatewayKeyOf` and mints the transcription token with it. The API holds no AI key of its own and
never falls back to one. `dictation.availability` tells surfaces whether to show the mic. `dictation.token` refuses
a user with no key with a 412 carrying `DICTATION_NEEDS_GATEWAY_KEY_CODE`.

**Read aloud uses the caller's own AI Gateway key.** `src/api/cloud/speech` synthesizes a reply sentence with `microsoft/mai-voice-2.1-flash` through the caller's own gateway key, from `generateSpeech` in `ai`. It caches the mp3 in Vercel Blob under `speech/<userId>/<sha256(model|voice|text)>` and answers a presigned URL the client plays without a header. `speech.availability` tells surfaces whether to show the speaker, and `speech.synthesize` refuses a user with no key with a 412 carrying `SPEECH_NEEDS_GATEWAY_KEY_CODE`. The API holds no AI key of its own here either.

## One app: `src/api` and `src/agent`

`main.ts` is the only entry. It hydrates the tier, validates env, asserts that the agent can boot, then
calls `createApp()` and `listen`. `create-app.ts` always mounts the root `AppModule` (`src/app.module.ts`):
`ApiModule` (`src/api/api.module.ts`), `AgentModule` (`src/agent/agent.module.ts`) and `HealthModule`.
It also mounts the drain hook that pauses held loops on shutdown. There is no host-free build and no flag: the
one service answers `api.byatlas.io` on one port.

`src/api` reaches the agent only through `src/agent/index.ts`. `src/agent` never imports `src/api`.
A boundary spec fails either direction.

## Runtime and tests

This package runs on **Bun** (`bun src/main.ts`, ESM, no build step) and tests with `bun test`.
Bun runs Nest's constructor `@Inject(...)` decorators under this package's tsconfig.
`test/bun-runtime.spec.ts` spawns the real app under `bun` and fails if a decorator is dropped.
`bunfig.toml`
preloads `nestjs-preload.ts` first. That preload settles `@nestjs/common` and `@nestjs/core` before the CJS
`@nestjs/throttler` requires them, which works around a Bun loader race that intermittently failed
specs with `require() async module ... is unsupported`. It then preloads the shared root `bun-test.setup.ts`
and `test.setup.ts` (env). `bunfig.toml` preloads apply only to `bun test`, not to `bun <file>` children,
so `test/fixtures/bun-di-probe.ts` imports `@nestjs/common` and `@nestjs/core` statically and the app graph
dynamically, like `main.ts` / `create-app.ts` do. Specs mock `../../../db`
with a synchronous `mock.module` factory over a statically imported fake. An `async` factory that
dynamic-imports the fake hangs the file under bun. Fake-timer helpers `advanceTimersByTimeAsync` and
`waitFor` live in `test/fake-timers.ts`. The other vitest-only helpers come from `@dltech/bun-test-shims`.

## Adding a route

Routes are nestjs-trpc routers, not controllers. The only controllers left are health, the
GitHub webhooks, and the agent's `/healthz`, `/mcp-oauth/callback` and `/oauth/*` client metadata.
- Write a `@Router({ alias })` class in the feature module. List it as a provider. Every method is a
  `@Query`, `@Mutation` or `@Subscription` that declares both `input` and `output` as zod schemas
  from `@dltech/atlas-wire`. The generated file may import only `@trpc/server`, `zod` and wire.
  `packages/api-router/src/__tests__/generated-imports.spec.ts` fails a procedure without `output`.
  Input objects are `z.strictObject`.
- Authenticate with `@UseMiddlewares(SessionMiddleware)` (a user session). That is the only
  principal. It arrives from `SessionModule` (`src/_module/session`), which every module reaches
  as a global provider. A procedure tunes the throttle with
  `meta({ throttle: { limit, ttlMs } | false })` (`src/_module/trpc/procedure-meta.ts`) and opts
  out of the session with `meta({ public: true })`.
- The generated `AppRouter` (`packages/api-router/src/generated/server.ts`) is committed. The
  pre-commit hook regenerates it when api or wire sources are staged. The CI `check` job fails on
  drift. `nestjs-trpc watch` keeps it current in `bun run dev`. Commit what the hook writes.
- Clients import `AppRouter` types from `@dltech/atlas-api-router`. They never import them from `apps/api`. Web
  uses its `api` client, and everything else uses `createApiClient`.
- Test a router with `createMixedApp` (`src/api/platform/accounts/accounts.router.fixture.ts`) or
  the feature's `*.router.fixture.ts`. Use supertest against `/v1/trpc/<alias>.<procedure>`.
  Queries are GET with `?input=<json>`, mutations POST the input as the JSON body.

## Artifact storage

Publishing writes through `ArtifactBlobStore`
(`src/api/cloud/artifacts/artifact-blob-store.ts`). Its only implementation is
`S3ArtifactBlobStore`, against the Cloudflare R2 bucket `atlas-artifacts` (`ARTIFACT_S3_ENDPOINT`,
`ARTIFACT_S3_REGION`, `ARTIFACT_S3_BUCKET`, `ARTIFACT_S3_ACCESS_KEY_ID`,
`ARTIFACT_S3_SECRET_ACCESS_KEY`). A missing key answers 503 at use. `apps/artifacts-host` reads the
same bucket through its `ARTIFACTS` R2 binding. That binding is strongly consistent, so a publish is live
when it reports ready. Each version keeps its source under `artifacts/<id>/_source/v<N>/<path>`
and its served files under `artifacts/<id>/_route/v<N>/<path>`. `routes/<id>.json` names the live
version. Nothing builds on the server: `artifact_push` builds in the session's pod and uploads both
directory trees. `commitPublish` switches the live version under a per-artifact advisory lock. See
`docs/artifacts.md`.

The artifact's data store is one R2 object per key under `artifacts/<id>/_data/<key>`, holding the
JSON body of one value of 1 MiB at most. `ArtifactDataService` backs the `artifacts.dataList`, `dataGet`,
`dataSet` and `dataDelete` procedures and the pod port. `apps/artifacts-host` reads and writes the same
objects through the same path helpers for its `/_atlas/storage` API.

`create` is the only path that mints a subdomain (`createArtifact` in `artifact-record.ts`). Every other
procedure addresses an owned subdomain: `beginPublish` resolves `ownedArtifact` first, so an artifact
that this user does not own, or a name with no row, is refused. The pod tools reach all of this through
`ARTIFACTS_PORT`: `src/agent` owns the port (`src/agent/control/artifacts-port.ts`), `ArtifactsModule`
binds it to `ArtifactsPodService`, and the host hands it to the tools as `PodControl.artifacts`.

## Layout

```
src/
  _core/      kernel: env module, decorators, ports, types. Imports nothing from slices.
  _lib/       infra adapters (crypto). Framework-light.
  _module/    shared injectable modules (session middleware + verifier port, tRPC middlewares).
  api/        api.module.ts + feature modules in two layers —
              platform/ (auth, accounts, sessions, previews, health) and cloud/ (secrets,
              mcp-servers, user-context, github). One-way rule:
              cloud may import platform, platform never imports cloud;
              enforced by src/api/architecture.spec.ts.
  agent/      sessions at runtime: claims them, wakes their sandboxes, drives the loop and
              publishes live frames. agent.module.ts is its Nest module, index.ts the only
              entry src/api may import.
  app.module.ts  the root — ApiModule + AgentModule + HealthModule + the drain hook.
  create-app.ts  composes the Nest app (CORS, parsers, pipes, filters) and inits it; never listens.
  main.ts     the only entry — hydrates env from the tier file when a DOTENV_PRIVATE_KEY
              is present, validates env, asserts the agent can boot, createApp(),
              graceful shutdown, listen.
.env.<tier>.enc  dotenvx tier files at the app root (committed; .env.keys, never).
test/         cross-cutting specs (env alignment).
```

Imports are plain relative paths. This package has no path aliases on purpose. tsc never
rewrites them, and every downstream toolchain (bundlers, tracers, containers) has broken on
them at least once. Relative imports work everywhere. Do not reintroduce them.

## Request bodies

The API stores no context archives. Context goes straight into the sandbox from the client, and
the old upload endpoints are gone. The global JSON body cap is 8 MB (`JSON_BODY_LIMIT` in
`src/_lib/body-limits.ts`) for every route: 4 MB of payload plus the base64 wrap that gets bodies
past Render's WAF (`RENDER.md`). User-layer uploads fit because the agent skips files
over 3,000,000 bytes (`MAX_USER_LAYER_FILE_BYTES`). A file of 3,000,000 bytes has a base64 body of 4,000,000 bytes.

## Deploy

Production is the Render web service `atlas-api` (`srv-dc314ot9el5s73d4igp0`, 2 instances) over
PlanetScale `atlas/main`. Render builds `apps/api/docker/Dockerfile` from this repo (context: the repo
root) and keeps its layer cache between builds, so a code-only deploy rebuilds only the source layer.
Render's auto-deploy is off. `.github/workflows/release.yml`'s `render-deploy` job deploys every push
to main by `commitId`. Background jobs run on trigger.dev. Nothing else hosts Atlas.
`RENDER.md` lists the workarounds for Render's edge WAF and what to remove if the API leaves Render.
- Image: `oven/bun` with only `@dltech/atlas-api` and `@dltech/atlas-daemon` installed and the daemon
  bundle built. Start: `bun run --cwd apps/api start`. Render's health check is `/healthz`.
  `scripts/check-api-image-context.ts` (in `bun run lint`) keeps the Dockerfile's bun pin, its daemon
  stage and the build-context ignore list in step with the workspaces.
- Migrate: the service's pre-deploy command is `bun run --cwd apps/api db:migrate:predeploy`
  (three-try retry, then `prisma db verify --strict`). A failure fails the deploy. The previous
  instance keeps serving, so the schema never half-applies.
- Render env: `DOTENV_PRIVATE_KEY_PRODUCTION_ENC`, `APP_TIER=production`, `BUN_VERSION`, `NODE_ENV`.
  The image carries no version stamp; `apiVersion` reads Render's `RENDER_GIT_COMMIT` through `EnvService`
  (`sections/deploy.ts`).

`api.byatlas.io` is a Render custom domain on the service, reached through an unproxied Cloudflare
CNAME to `atlas-api-w2nw.onrender.com`. The MCP OAuth `redirect_uri` is
`https://api.byatlas.io/mcp-oauth/callback`. Render routes a custom domain by host, so moving it
between services takes effect when it is attached to the new one (about 2 s of 404 when it moved on
2026-11-24); the CNAME is not on that path.

`.github/workflows/release.yml` runs on every push to main, one release at a time. Its `render-live`
job waits for the Render deploy of `GITHUB_SHA` to go live, or to be superseded by a newer deploy. It
then probes `https://api.byatlas.io/healthz`. `.github/workflows/trigger.yml` and `web-ota.yml`
wait for the same live deploy, so trigger tasks and the Mac web payload never run ahead of the
migrated schema.

The migration is the only thing that applies schema in a deployed tier. The app never applies schema,
because it holds no DDL rights by design. The migration connects through
`DIRECT_URL` (PlanetScale's direct endpoint, :5432) when the tier supplies one. It falls back to
`DATABASE_URL` (`packages/db/prisma.config.ts`), which is its PgBouncer on :6432. A migration's session-level
lock does not survive
the pooler, and a killed job once left the lock pinned on a pooled backend so every later run timed
out acquiring it (P1002). `scripts/migrate-deploy.mjs` retries the deploy three times with a 20 s
backoff. The pre-deploy runs it before the verify step. The verify step sets `DATABASE_URL` to
`DIRECT_URL` for the same reason.

**Fix forward, never roll back.** A bad deploy is repaired by the next merge. Prisma 8 has no
down-migrations, and nothing here writes down-DDL.

**Drop or rename a column in two deploys.** The old instances keep serving until the new one is
live, and `db.orm.public.<Model>` reads select every column in the contract, so a DROP in the same
deploy fails their reads with "column X does not exist" (`Session.sandboxProvider`, #3242,
2026-11-30: about 2 minutes of failed claims). Deploy 1 has no migration: it stops writing the
column and makes every ORM call on the model list its columns with `.select('a', 'b', ...)`
(`first`, `where().all()` and the RETURNING of `upsert`). Once deploy 1 is live on Render and
trigger.dev, deploy 2 carries the schema change and the DROP, planned with
`bunx prisma migration plan --name <slug> --delete Model.column`. The plan does not update
`packages/db/migrations/app/refs/db.json`: set its `hash` to the new migration's `to` by hand and keep `invariants`
(`SessionView.version`, #3306 then #3310). After deploy 2, search the Render logs for
"does not exist".

Lost data comes back from PlanetScale's backups. A restore never happens in place. Pick
a backup or a point in time (up to 5 minutes ago) under Backups and restore it to a **new
branch**. Reset the role password there. Then run `dotenvx set` for both URLs to the new branch's host,
and redeploy. A restore reaches only as far back as the backup retention (2 days on the default
schedule), so check that the window is wider than the gap between a bad migration landing and
an operator noticing it. https://planetscale.com/docs/postgres/backups/point-in-time-recovery

`GET /v1/health` answers 503 when `prisma_contract.marker` names an older contract in the
migration graph than the one this build was emitted against (`contractStorageHash`). Drift then
shows up on the health check instead of as 500s. A database that the health check cannot reach is reported as
`unknown` and stays healthy. A cold start is not drift.

## Background work

Work that must outlive the request goes to `BackgroundWork.keepAlive`
(`src/_core/ports/background-work.ts`), bound to `ProcessBackgroundWork`. It tracks every promise and
waits for them at shutdown, capped at 5 s (`BACKGROUND_WORK_SHUTDOWN_CAP_MS`). The GitHub App hook
keeps its installation sync on it.

## Auth

better-auth is mounted through `@thallesp/nestjs-better-auth` in `src/api/platform/auth/auth.module.ts`,
with the `bearer` and `deviceAuthorization` plugins. Middlewares and guards never import
better-auth. They depend on the `SESSION_VERIFIER` port (`src/_core/ports/session-verifier.ts`),
bound by `SessionModule.withVerifier(...)`. Every procedure is protected by
its router's `SessionMiddleware`, and a bearer that `SESSION_VERIFIER` does not recognise is a 401.
`meta({ public: true })` opts one out. The remaining REST controllers carry no session guard:
health is open and the webhooks verify an HMAC. `ClientVersionGuard` and `ThrottlerGuard` stay
global for those REST routes. The retired v1 sandbox and local-pod lease tokens authenticate
nothing: their principals, their lookup cache and the `sandboxReachable`/`podReachable` procedure
meta are gone (slice 4a of `docs/slices/v1-retirement.md`).

The device-authorization flow is how the TUI logs in. The pages live in `apps/web` (Vercel,
`byatlas.io`). The API only exposes the better-auth endpoints. `WEB_ORIGIN` is what points
the device `verificationUri` at the web app. The device page must claim the code
(`GET /api/auth/device?user_code=…`) while signed in, or approve and deny do not work.

## GitHub identity is an OAuth App; webhook transport may be a GitHub App

GitHub connect (user auth) uses the browser authorization-code flow against a plain **OAuth App** (`GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`), with the device flow kept only for headless or SSH TUI sessions.
The registered callback is `https://api.byatlas.io/v1/github/oauth/callback`. The callback finds the user from the open `github` browser-return state, never from a browser cookie.
That is per-user delegation. The API and sandboxes act with the user's own permissions, so nothing
is ever installed on a repo or org for auth. A GitHub App would invert that for auth. User tokens
become the intersection of user access, app permissions, and installation coverage, so a repo the app is not
installed on answers 404. The device flow ignores the requested scopes. User-to-server tokens
expire after 8 hours. Both connect paths therefore refuse a grant whose `scope` is missing any of
`repo read:org admin:repo_hook admin:ssh_signing_key workflow`. An `admin:X` grant satisfies `write:X` and `read:X`.
The API refuses the grant rather than store a token that can only ever see public repos. `workflow` is listed because sandboxes push with this token, and GitHub rejects a push touching `.github/workflows/*` without it. `admin:ssh_signing_key` is listed because `DELETE /user/ssh_signing_keys/{id}` needs `admin:`, and rotate or revoke of the commit-signing key deletes the old one. Older connections keep working for everything else. They get `github-signing-scope-missing` from `/v1/ssh-signing-key` until they reconnect.

**Webhook transport is separate, and there a GitHub App is allowed.** A per-repo personal webhook
needs the subscribing user to be a repo admin. On an org repo where the user is not a repo admin, PR events
(`pull_request_review`, `pull_request_review_comment`, `issue_comment`) are degraded to polling, and
inline review comments never arrive. The Atlas GitHub App (`GITHUB_APP_SLUG`, owned by
`dennisofficial`) fixes that. Any org admin installs it once. GitHub then delivers the app's webhook to
`POST /v1/github/app/hook`, verified with `GITHUB_APP_WEBHOOK_SECRET`. The delivery routes to
subscribers exactly like a per-repo hook. Routing precedence per repo: app installation > personal
hook > poll-backed. User auth stays OAuth and never uses the app. The app also reads: a webhook's
REST fill of an App-covered repo uses the installation token (`GithubInstallationTokens`, minted
and cached per installation). Webhook handling therefore needs no user. Only a personal-hook repo borrows
the hook creator's or a subscriber's token. Only uncovered repos are polled.

## Env

House dotenvx conventions: each app keeps its encrypted per-tier files at its root as
`.env.<tier>.enc`. `.env.keys` and `.env.personal` are git-ignored. `test/env-alignment.spec.ts` enforces
key parity across tiers. It also fails on any tier line that is not a comment, a blank or an
`encrypted:` assignment, because an unquoted multi-line value lands as bare lines that dotenvx never
encrypts. The repo pre-commit hook (`lefthook.yml`, installed by the root `postinstall`) runs
`dotenvx ext precommit` and `scripts/check-env-tiers.ts`. Add a variable in lockstep. First add the right
`sections/*.ts` Joi rule and
interface field. Then add the key line in every tier file, commented with a recognized reason where
a tier does not supply it. Then run `dotenvx set` to fill values in place. Typed access is
`env.get('KEY')` via `EnvService`. Never read `process.env` in app code. Code that runs before Nest DI
exists builds one with `validatedEnvService()`. The sanctioned exceptions are `auth.server.ts`, which
constructs before Nest DI exists, and the tier loaders `src/api/hydrate-env.ts`, which fills `process.env` before anything
can validate it.

Local boot: `bun run db:up` (docker Postgres on 5433), `bun run db:migrate`, `bun run db:seed`,
`bun run dev`. An API without a deploy commit sends nothing to PostHog; set `ATLAS_TELEMETRY=1` to
test a capture against the production project. An existing local database migrated by Prisma 7 first needs a one-off
`bun run env:inject -- bun run --cwd ../../packages/db prisma db sign 20261022T0209_baseline --no-advance-ref` (see `packages/db/AGENTS.md`).
Migrations run through `db:migrate`, which is dotenvx-injected. In production they run as the Render
pre-deploy command, `db:migrate:predeploy`. The app process never runs them.

## Redis

`src/_lib/redis` (`RedisService`, `RedisModule`) is the one Redis seam. Nothing else constructs an
ioredis client. `client()` is the shared, lazy command connection. A subscriber takes its own
connection from `duplicate()` and owns its teardown. A subscribed connection answers only pub/sub commands.
Postgres remains the durable source of truth. Redis carries notifications plus the
GitHub request coordinator (`GithubRequestCoordinator`): request-budget windows, refresh retry
cursors and repository-access proofs. One proof is kept per credential and repo. A grant is kept without expiry
until GitHub ends it. A denial is kept 30 seconds. A grant ends on a real signal from a call with that
user's own token. A 401 drops every grant of the credential. A repo 403/404 drops that repository's grant.
Redis eviction only costs one re-proof. It never deletes durable PR
state. There are no per-connection leases. `githubPrs.states` replays the cached states of the
user's subscribed and linked PRs and forwards fanout frames. It proves a linked repo's access once,
when it first sees that repo without a grant. A configured Redis outage parks budgeted GitHub work until it
recovers. Cached replay and live streams stay usable. Budget windows are kept per credential
fingerprint. `githubFetch` feeds GitHub's `x-ratelimit-*` headers back. Under 5% remaining, background
work (poll, hook and app sweeps) is refused until reset. Deliveries and foreground reads go on.
A secondary-limit 403 cools the credential down for `retry-after` or 60 s. The budget covers
access checks, subscription and hook setup, refreshes, webhook REST fills and the repository, branch and
tree pickers. A subscribe proves a user's access with the PR read it was already making. It never makes a
`/repos` call of its own. OAuth device flow and SSH signing-key management keep their own controls.
Local dev needs Redis: the app boots the agent in-process, and the agent refuses to start without
`REDIS_URL`. `isConfigured()` is `false` when `REDIS_URL` is unset, and callers choose local-only
behaviour there. `client()` and `duplicate()` throw rather than reach for localhost.

## Background jobs

trigger.dev is a required platform for this package, not an optional add-on, but this package
deploys no worker. The v1 project (`proj_yvwotwceptrneuuasamk`, org DL Technologies LLC) has no code
left, and every task lives in `apps/trigger`, which `.github/workflows/trigger.yml` deploys.
`@trigger.dev/sdk` stays a dependency for the dispatch seam.
- **One dispatch seam.** API code enqueues work through `JobDispatcher`
  (`src/_core/ports/job-dispatcher.ts`), bound globally by `TriggerModule`
  (`src/_lib/trigger/`). `dispatch({ task, payload, idempotencyKey, tags })` returns `{ runId }`.
  An SDK failure throws `JobDispatchError` carrying the task id. A payload the contract's schema rejects
  throws the same error. Nothing ever falls back to running the work in-process. `trigger-job-dispatcher.ts` is
  the only file in `src/api` or `src/_lib` that imports `@trigger.dev/sdk`.
  `src/api/trigger-boundary.spec.ts` enforces that rule.
- **One project, one key.** `JobsProjectDispatcher` carries `TRIGGER_JOBS_SECRET_KEY`, the jobs
  project's key, and queues every task. The key is required, and a missing one fails boot. Local uses
  the dev key (`tr_dev_…`); specs and the CI image probe use a fixture. The v1 project's
  `TRIGGER_SECRET_KEY` and its dispatcher went with the v1 request lanes (slice 4c).
- **Contracts are owned by the caller.** A task's id, zod payload schema and
  `Task<id, payload, output>` type live in a contract file next to the feature that dispatches it
  (`src/_lib/trigger/notify-send.contract.ts`). The file exports them as a `TaskContract`, so the
  two stay in step without the API depending on a worker's graph.
- **Timers run only where asked.** `GithubSweepSchedulerService` owns the 30 s and 60 s
  intervals. It starts them on bootstrap only when `EnvService` reads `GITHUB_SWEEPS_IN_PROCESS=1`,
  which the `dev` script sets. `bun run dev` keeps sweeping, while the Render service and trigger.dev
  instances never run timers. Prod sweeps are trigger.dev schedules.

## Rules that differ from the rest of the repo

- `bun:test` specs are colocated `*.spec.ts`. Specs that need data run against real Postgres through
  `useTestDatabase()` from `@dltech/atlas-db/testing` (a local lane on :55441, a service container in
  CI). They never use an in-memory fake. `db` is a lazy proxy, so importing it never connects.
- Everything else from the root AGENTS.md still applies: 300-line files, no `as any`, no
  ts-ignore, E-prefixed enums, `handle`-prefixed handlers, named parameters, no comments that
  restate the code.
