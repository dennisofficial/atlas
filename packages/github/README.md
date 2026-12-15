# @dltech/atlas-github

The GitHub domain of Atlas: the App client and installation tokens, the webhook intake and its
delivery pipeline, the pull-request state store, the polling sweeper, and the subscriptions that
track a repository or a pull request. `apps/api` drives it through thin Nest adapters, and
`apps/trigger` runs its sweeps.

## Owns

- The GitHub App client, installation tokens, and the installation sync from the GitHub API.
- Webhook signature checks, event filtering, and the delivery pipeline: store, outbox, mailbox,
  fan-out, and the effects a thread sees.
- The pull-request state rows, their reconcile and mergeability decisions, and the checks tally
  that feeds them.
- Repository tracking: hook lifecycle, the refresh queue, the poll sweeper, and the request budget
  that keeps under GitHub's rate limit.
- Subscriptions of a thread to a repository, a pull request or a workflow run, and the frames that
  reach a client.
- Check annotations, review-comment excerpts, and branch protection reads.

## Does not own

- The HTTP routes and their guards. `apps/api` owns the controllers, the tRPC routers and the
  status mapping from `GithubHttpError`.
- The database schema. `@dltech/atlas-db` owns the rows; this package reads and writes them.
- Configuration storage. The caller builds a `GithubConfig` and passes the ports it needs.

## Entry points

| Import                         | Use it for                                                  |
| ------------------------------ | ----------------------------------------------------------- |
| `@dltech/atlas-github`         | Every service, policy, store, port and error of the domain. |
| `@dltech/atlas-github/testing` | Seeds, fakes and fixtures for a spec.                       |

## Capabilities

### The App and its tokens

- `GithubAppClient`, built from a `GithubConfig`, signs an App JWT and mints installation tokens.
- `GithubAppInstallationsService` and `GithubAppSyncService` keep the installation rows current.
- `GithubInstallationTokens` caches a token per installation until shortly before it expires.
- `GithubFillTokens.find({ repoFullName, installationId })` gives the token for a repository. It is
  the App installation token when there is one, else the token of the hook creator or of a live
  subscriber.
- `GithubAppInstallNoticeService` recommends the App for a repository with no App coverage and no
  hook, once per user and repository, and `dismiss` records that answer.

### Webhooks and delivery

- `verifyGithubSignature` decides whether a delivery is authentic.
- Every subscriber of a pull request gets every notice for it.
- `GithubDeliveryService` turns a webhook payload into store writes and queued outbox rows. Its
  `handle` can return a `followUp` promise: work that already sits durable in the outbox, such as
  the mergeability re-reads after a base-branch push. The webhook controller answers GitHub at once
  and keeps the follow-up alive in the background, so GitHub's 10 s delivery timeout never trips.
- `GithubWebhookInboxService` stores every authentic delivery, keyed by the delivery id, before
  any processing, and retries the ones that never processed.
- `GithubPrOutboxDispatcher` claims rows, runs them, parks a failure for a retry, and dead-letters
  one that keeps failing. Rows of kind `wake` or `thread-signal` are never claimed, so they stay in
  the table unread.
- `GithubPrEventMailboxService` keeps one delivery per thread and event, with a lease and an ack.
- `GithubPrFanoutService` pushes a state change or an event to the client frames of a stream.

### Pull-request state

- `GithubPrStore` writes a folded pull-request row and appends its event.
- `buildPrApplyWiring({ fanout, reads, budget, fillTokenOf })` builds the `store`, `dispatcher`
  and `mailbox` that apply a pull-request event to a thread.
- `GithubPrReconcile`, `GithubPrMergeabilityRefresh` and `applyObservedPull` decide what the row
  says next, and `foldStateOfRow` folds a stored row into the fold state.
- The per-head verdict ledger announces a verdict once per settlement. The outbox holds a green
  verdict until a read of the head's check suites shows no queued workflow. A running read after an
  announced verdict sends one `ci-restarted` event.
- `readCommitChecks` and `commitChecksTally` read and tally check runs and statuses,
  `failedChecksOfRows` gives the failed ones, and `pruneCommitChecks({ now })` deletes the rows
  older than the retention window.

### Tracking, polling and subscriptions

- `refreshGithubQueue` walks the due tracking targets under `GithubRequestCoordinator`.
- `GithubPollSweeperService` seeds targets, polls them, and expires the ones nobody watches.
- `GithubHookLifecycleService` and `GithubHookRetirement` create, repair and retire a repository
  hook.
- `GithubSubscriptionsService` subscribes a thread to a pull request or a branch, and writes the
  target's current state.
- `recordWorkflowRunFinished({ payload })` gives each workflow-run subscription the completed run
  that matches it, and ends that subscription. The notice carries `subscriptionEnded: true`. A
  selector takes the first run that is not cancelled and that covers its pinned commit.
- `GithubSubscriptionTargetStates` reads the current state of a subscription target, and
  `githubAppTargetStatesOf({ appId, appPrivateKey })` builds it from the App credentials.
- `prStreamFrames({ signal, attach, onEnded? })` turns a fan-out attachment into the frames of a
  PR stream. `onEnded` gets how the stream ended: an `EPrStreamEnd` reason, the lifetime and the
  frame count.
- `GithubPrEventMailboxService` gives the `replayUndelivered`, `replayForThread` and
  `acknowledge` steps of a stream.
- `buildGithubSweeps({ config, cipher, redis })` builds `pollSweeper`, `hookSweep`, `webhookInbox`,
  `deliveries`, `outbox`, `store` and `fanout` over one request coordinator. `dispose` tears the
  fan-out down.

### Connect a user account and read repositories

- `GithubService.connectWithToken({userId, accessToken, scope})` checks scopes, verifies the GitHub
  identity and stores the encrypted token. Both browser redirect and device grants use it.
- `GithubDeviceClient.exchangeRedirectToken({clientId, clientSecret, code, redirectUri})` exchanges
  a browser authorization code. Its device methods remain for SSH and headless TUI sessions.
  A spec supplies `fetchFn` for either path.
- `GithubRepoReads` lists repositories, branches and trees, reads a file, and reads the last four
  commits on a branch (`recentCommits`, one GraphQL call with authors, signature and check rollup).

### Ports

- `GithubConfig`: the App id, private key, App slug, OAuth client id and secret, and public API URL.
- `GithubSecretCipher`, `GithubRedis`, `GithubDrain`: small structural ports.
- `githubRedisOf({ url })`: a `GithubRedis` over one lazy ioredis connection, with `close()` for a
  worker that builds its graph per run. `@dltech/atlas-pods`' `SecretCipher` is a
  `GithubSecretCipher` already.
- `GithubHttpError`: a failure with a status, which the caller maps to its own HTTP error.

### Logging

- `githubLogOf(context)` returns the logger for one context. Its default writes to the console;
  `setGithubLogSink` replaces it, and `apps/api` points it at the Nest `Logger`.

## Usage

```ts
import { GithubAppClient, GithubConfig, setGithubLogSink } from '@dltech/atlas-github'

setGithubLogSink((context) => ({
  log: (line) => console.log(`${context}: ${line}`),
  warn: (line) => console.warn(`${context}: ${line}`),
  error: (line) => console.error(`${context}: ${line}`),
}))
const config = new GithubConfig({ appId, appPrivateKey, clientId })
const client = new GithubAppClient(config)
```

## Rules

- Build every service with `new`. There are no decorators and no container in this package.
- Treat `GithubHttpError` as the only error a caller must map. Every other failure is a bug.
- Read the package through its entry points. Never import a deep path.

## See also

- `apps/api/src/api/cloud/github` for the Nest adapters, controllers and routers.
- `packages/core/src/github` for the pure reducers this package folds with.
