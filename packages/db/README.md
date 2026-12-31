# @dltech/atlas-db

Atlas Cloud's Postgres contract, migrations and runtime client, on Prisma 8. Server-side code only:
`apps/api`, the Trigger.dev worker, `packages/control`, `packages/github`, `packages/memory`,
`packages/pods` and `packages/previews` import it.

## Owns

- The Prisma contract under `src/prisma/schema/`, and the emitted `contract.json` and `contract.d.ts`.
- The migrations under `migrations/`, and the `db` ref that points at the graph tip.
- The runtime client: one shared `pg` pool and the `db` proxy over it.
- The test-database helpers and the dev seed.

## Does not own

- A query for a feature. `@dltech/atlas-control` and the API services own their own queries.
- Better-auth. It writes its own models through `sharedPool()`.
- The migrations of another service. Only this package owns a migration.

## Entry points

| Import                           | Use it for                                                         |
| -------------------------------- | ------------------------------------------------------------------ |
| `@dltech/atlas-db`               | The `db` client, the pool, the errors and the row and model types. |
| `@dltech/atlas-db/testing`       | `useTestDatabase` and the seed helpers for a spec.                 |
| `@dltech/atlas-db/testing/env`   | Sets `DATABASE_URL` to the run database in the test lane.          |
| `@dltech/atlas-db/migrations`    | `migrationGraphHashes()`, the hashes of the migration graph.       |
| `@dltech/atlas-db/contract.json` | The emitted contract as JSON data.                                 |

## Capabilities

### Query the database

- `db`: a lazy proxy over one shared pool. Importing the package does not connect. The first use
  of `db` reads `DATABASE_URL` and connects.
- `db.orm.public.<Model>`: the native ORM query.
- `db.transaction(async (tx) => …)`: one transaction. A helper takes `tx: Tx`.
- `createDb(pool)`, `sharedPool()`, `closeSharedDb()`.
- `createPool(url, options?)`: the pool. `PoolOptions` sets the query and transaction deadlines, the
  idle connections it keeps, and the handler of a transaction timeout. `DATABASE_POOL_MAX` in the
  environment sets the maximum number of connections, 10 by default.
- `configureSharedPool(options)`: gives the shared pool its options. Call it before the first use
  of `db`, `sharedPool()` or better-auth.
- `contract`, `contractStorageHash`, `Models`, `Row`, `Scalars`, `Shape`, `Db`, `Tx`.
- `and`, `not`, `or`: the query combinators.

### Run an effect once

- `onceByStep({ db, threadId, stepKey, run, encode, decode })`: runs `run` and stores its result
  under (`threadId`, `stepKey`) in one transaction; a replay returns the stored result, runs nothing.
- `claimEffectReceiptIn`, `completeEffectReceiptIn`, `readEffectReceiptIn`: the same receipt inside
  a transaction the caller already holds. Receipts are never deleted.

### Read an error

- `isUniqueViolation(error)`: says if the error is the SQLSTATE 23505.
- `violatedConstraint(error)`: the constraint name of a unique violation.
- `databaseErrorCode(error)`, `isNoRows(error)`: the other checks.
- `retryOnConnectionLoss(work)`: runs `work` again after a lost connection, at most three times. It
  does not retry a transaction that hit its deadline or a commit that failed.
  `isRetryableConnectionLoss(error)` is the check alone.
- `TransactionDeadlineError`: a transaction stayed open past the whole-transaction deadline. It
  carries the times, the number of statements, the last statement and the most frequent one.
- `DEFAULT_TRANSACTION_TIMEOUT_MS`: the deadline the pool applies by default, 30 s.

### Take an advisory lock

- `lockAdvisoryXact({ tx, key, waitMs?, attempts?, sleep? })`: takes
  `pg_advisory_xact_lock(hashtextextended(key, 0))` inside the caller's transaction. By default it
  makes four attempts of 5 s each. It throws `AdvisoryLockTimeoutError` when the lock stays taken.
  `waitMs` times `attempts` must not exceed 24 s, or it throws a `RangeError`.

### Test against Postgres

- `useTestDatabase()`: registers `beforeAll` and `beforeEach`. It builds one template database per
  migration set, and it calls `truncateAll()` before each test.
- `truncateAll()`: empties every table in the `public` and `v1_archive` schemas. It skips foreign keys
  and row triggers.
- `ensureTestDatabase()`, `countQueries()`, `seedUser`.
- Preload `@dltech/atlas-db/testing/env` in `bunfig.toml`. Without it, `ensureTestDatabase()` throws.
- The lane is `ATLAS_TEST_DATABASE_URL`, default
  `postgresql://atlas:atlas@localhost:55441/atlas_test`. The host must be local, and the database
  name must start with `atlas_test`.

## Usage

```sh
bun run contract:emit        # after a change under src/prisma/schema
bunx prisma migration plan --name <slug>
bun run db:test:up           # local test Postgres on :55441
bun run test
```

From `apps/api`, with the local tier env injected:

```sh
bun run db:up                # docker Postgres on :5433
bun run db:migrate           # migrate the database to the committed db ref
bun run db:seed
```

Seed the users a spec needs:

```ts
import { db } from '@dltech/atlas-db'
import { seedUser } from '@dltech/atlas-db/testing'

for (const id of ['user-a', 'user-b']) await seedUser({ db, id })
```

## Rules

- Import this package only in server-side code. It needs a database connection.
- Run the specs against a real Postgres. Do not mock the client.
- Read a unique violation with `isUniqueViolation`. There is no P2002 code under Prisma 8.
- Pin `pg` 8.22.0 and `@types/pg` 8.20.4. Another version makes `createDb(pool)` fail to typecheck.

## See also

- [`packages/db/AGENTS.md`](AGENTS.md): the contract, migration and skill rules.
- `.agents/skills/prisma-8/SKILL.md`: the vendored Prisma 8 skill. Load it before a change to the
  contract or a migration.
