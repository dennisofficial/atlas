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
  status mapping from `GithubHttpError` and `GithubUserReadFailed`.
- The database schema. `@dltech/atlas-db` owns the rows; this package reads and writes them.
- Configuration storage. The caller builds a `GithubConfig` and passes the ports it needs.
- The pure reducers this package folds with. `@dltech/atlas-core` owns them.

## Entry points

| Import                         | Use it for                                                  |
| ------------------------------ | ----------------------------------------------------------- |
| `@dltech/atlas-github`         | Every service, policy, store, port and error of the domain. |
| `@dltech/atlas-github/testing` | Seeds, fakes and fixtures for a spec.                       |

## Capabilities

### The App and its tokens

- `GithubAppClient`, built from a `GithubConfig`, signs an App JWT and mints installation tokens.
  `mintInstallationToken({ installationId, repositoryIds, permissions })` limits a token to those
  ids and permissions. `repoInstallation({ repo })` gives the installation and its
  permissions, or `null`. `revokeInstallationToken({ token })` ends a token with the token itself.
- `GithubBot`, built from a `GithubAppClient`, gives a session the token of the Atlas bot.
  `access({ userId, userToken, repos, fresh })` answers `{ ok: true, token, expiresAt, permissions }`,
  or `{ ok: false, reason }` that names the repository and what is missing. The first repository
  must pass: the user's own token has push access to it, and the installation has `contents: write`
  and `pull_requests: write`. Other repositories join the token when they share the installation and
  the user can push to them. The token is minted for the ids of the repositories the access check
  answered for, so a renamed or transferred repository is followed and never matched by name. It
  carries `contents`, `pull_requests` and `issues` write, `metadata`, `checks` and `statuses` read,
  and `actions` read and `workflows` write, each only when the installation has it.
  The token and the proof of push access are cached apart. `userToken` is read on every call, so a
  disconnected user is refused at once. A proof belongs to one credential and lives five minutes.
  `fresh: true` proves again. A token with less than 30 minutes left is minted again. A refusal
  (no connection, no push access, or GitHub answering 401, 403, 404 or 422) is an answer. A rate
  limit, a 5xx or a network failure throws, so a caller can keep the token it holds.
  `identity({ token })` is the name and noreply email of the bot user.
  A refusal of the user's access also ends the tokens already released: `GithubBot` revokes them.
  A missing connection ends every token of the user, a 401 every token of that user and
  credential, and lost push access the tokens that cover that repository. A token whose check or
  mint a refusal overtook is revoked and refused. An outage or a rate limit revokes nothing, and
  neither does a refusal of the App itself. A failed revoke is retried once and logged, and the
  token then lives until it expires. An instance revokes only the tokens it released.
- `GithubAppRequestError` is what `GithubAppClient` throws, with `status` and `rateLimited`.
- `GithubAppInstallationsService` keeps the installation rows current from the GitHub App API.
- `GithubAppSyncService.syncIfDue()` uses `GithubAppSyncGate` to limit periodic sync to once per 15 minutes. Redis shares the gate across instances. Without Redis, each gate keeps its own interval. A failed sync releases the claim for a retry.
- `GithubInstallationTokens` caches a token per installation until shortly before it expires.
- `GithubFillTokens.find({ repoFullName, installationId })` gives the token for a repository. It is
  the App installation token when there is one, else the token of the hook creator or of a live
  subscriber.
- `GithubAppInstallNoticeService` recommends the App for a repository with no App coverage and no
  hook, once per user and repository, and `dismiss` records that answer. `dismissedAmong({ userId,
  repoFullNames })` answers the dismissals in one read.
- `GithubRepoTrackingService.trackingFor({ userId, repos })` answers coverage for each repo the
  caller can reach — its own projects' repos and the repositories of PRs linked to its sessions —
  plus the install url for every polled repo the user has not dismissed. `dismiss({ userId,
  repoFullName })` records the dismissal. It reads both coverage sources once for the whole batch.

### Webhooks and delivery

- `verifyGithubSignature` decides whether a delivery is authentic.
- `handleSupplementaryEvent({ event, payload, deliveries })` runs a `workflow_run` or
  `merge_queue_entry` delivery and answers `true`. When it answers `false`, pass the delivery to
  `GithubDeliveryService.handle`.
- `GithubDeliveryService` turns a webhook payload into store writes and queued outbox rows. Its
  `handle` can return a `followUp` promise for work that the outbox already holds. Answer GitHub
  first, and keep the promise alive in the background.
- `GithubWebhookInboxService` stores every authentic delivery, keyed by the delivery id, before
  any processing, and retries the ones that never processed.
- `GithubPrOutboxDispatcher` claims rows, runs them, parks a failure for a retry, and dead-letters
  one that keeps failing.
- `GithubPrDiscussionDeliveryService` turns an issue-comment, review or review-comment webhook into one mailbox row for each subscribing user. It skips events without subscribers.
- `GithubPrEventMailboxService` keeps one delivery row per thread and event. A replay lease holds an unread row, and `acknowledge` ends the lease after a thread journals the event.
- `GithubPrFanoutService` pushes a state change or an event to the client frames of a stream. It writes through a `PrFrameBus`. `LocalPrFrameBus` carries a frame inside one process only, and `RedisPrFrameBus` carries it to every API instance.

### Pull-request state

- `GithubPrStore` writes a folded pull-request row and appends its event.
- `updated_at` has a resolution of one second, so two changes of one second can arrive in either
  order. A webhook that differs from the stored row of that second in head, base or state queues a
  read of the pull request now, and one more after `PULL_READ_AGAIN_AFTER_MS`. The answer of the
  read that started last wins, for its mergeability too. A read that reopens a closed row of that
  second queues both reads, because it can have started before the close. A check for a head that
  no open pull request stores queues the same two reads for the pull requests on its branch or
  number.
- While a deploy runs, a trigger worker of the old version can use up these reads. The next change
  of the pull request corrects the row.
- `buildPrApplyWiring({ fanout, reads, budget, fillTokenOf })` builds the `store`, `dispatcher`
  and `mailbox` that apply a pull-request event to a thread.
- The per-head verdict ledger announces a verdict once per settlement. The outbox holds a green
  verdict until a read of the head's check suites shows no queued workflow, or until the last retry. A running read after an
  announced verdict sends one `ci-restarted` event.
- The first failed check of a head whose checks still run sends a `failed` verdict with
  `settled: false`. A user whose `github.prEvents.verdictTiming` setting is `settled` does not get
  it.
- `pruneCommitChecks({ now })` deletes the check rows older than 14 days.

### Tracking, polling and subscriptions

- `readRepoTracking()` gives the `RepoTracking` of the App installations and active hooks.
  Its method `trackingOf(repoFullName)` answers `ERepoTracking.App`, `ERepoTracking.User` or `ERepoTracking.Polled`;
  the last means the repo has no installation and no hook.
- `GithubPollSweeperService.handlePoll()` seeds targets, polls the due ones within the request
  budget, and expires the ones nobody watches. For 10 minutes after a pull target expires, it still
  polls the target while the pull is open.
- The same poll delivers workflow-run subscriptions on a repository that only polling covers. A run
  reaches a thread once, from the poll or from the webhook. `GithubRunReads` is the REST reader it
  takes.
- `GithubHookLifecycleService` creates and repairs a repository hook.
  `GithubHookSweepService.handleSweep()` syncs the App, retires the hooks that the App now covers,
  and checks the held hooks for liveness.
- `GithubSubscriptionsService` subscribes a thread to a pull request or a branch, and writes the
  target's current state.
- A workflow-run subscription ends with its first matching completed run, and the notice carries
  `subscriptionEnded: true`. A workflow selector skips a cancelled run and a run older than its
  pinned commit.
- `githubAppTargetStatesOf({ appId, appPrivateKey })` builds the reader of a subscription target's
  current state from the App credentials.
- `prStreamFrames({ signal, attach, onEnded? })` turns a fan-out attachment into the frames of a
  PR stream. `onEnded` gets how the stream ended: an `EPrStreamEnd` reason, the lifetime and the
  frame count.
- `GithubPrEventMailboxService.replayUndelivered({ userId })` includes unconsumed events after the replay lease expires. Supply a `GithubThreadReplay` callback to use `replayForThread({ userId, threadId })`. The callback leases its events with `claimDeliveries({ threadId, eventIds, leaseUntil })`, and `eventDtoOf(row)` shapes each one.
- `buildGithubSweeps({ config, cipher, redis })` builds `pollSweeper`, `hookSweep`, `webhookInbox`,
  `deliveries`, `outbox`, `store` and `fanout` over one request coordinator. `dispose` tears the
  fan-out down.

### Connect a user account and read repositories

- `GithubService.connectWithToken({userId, accessToken, scope})` checks scopes, verifies the GitHub
  identity and stores the encrypted token. Both browser redirect and device grants use it.
- `GithubDeviceClient.exchangeRedirectToken({clientId, clientSecret, code, redirectUri})` exchanges
  a browser authorization code. Its device methods remain for SSH and headless TUI sessions.
  A spec supplies `fetchFn` for either path.
- `REQUESTED_SCOPES`: the OAuth scopes Atlas asks for. `hasSigningScope(granted)` tells if a grant
  can manage SSH signing keys.
- `GithubRepoReads` lists repositories, branches and trees, and reads a file.
- `GithubRepoReads.recentCommits({ source, token, owner, repo, ref })` reads up to four commits in one GraphQL call. Pass `ref: null` for the default branch. `RecentCommitsPage` includes the branch's commit list URL, or `url: null` if the read finds no repository. Each `RecentCommit` includes signature data and its authors: the GitHub login and avatar URL of each author with a GitHub account, or the git name with `avatarUrl: null` otherwise. Without a check rollup, `checks` is `null`.
- `GithubUserReads` reads with the token that the caller passes: a user's OAuth token, or the App installation token of a covered repository. It reads check annotations, head checks, and a pull request with its required contexts. It also reads, creates, updates and deletes repository hooks.
- `GithubHeadReads` reads the pulls of a head branch and the parent of a fork. Each instance caches the parent by repository name.

### Ports

- `GithubConfig`: the App id, private key, App slug, OAuth client id and secret, and public API URL.
- `GithubSecretCipher`, `GithubRedis`, `GithubDrain`: small structural ports.
- `githubRedisOf({ url })`: a `GithubRedis` over one lazy ioredis connection, with `close()` for a
  worker that builds its graph per run. `@dltech/atlas-pods`' `SecretCipher` is a
  `GithubSecretCipher` already.
- `GithubHttpError`: a failure with a status, which the caller maps to its own HTTP error.
- `GithubUserReadFailed`: a failed read with the GitHub status. Check `rateLimited` and the optional `retryAfterMs` before a retry.
- `GithubRequestCoordinator` holds the request-budget windows, the refresh cursors and the repository-access proofs. It uses Redis when the port is configured, else the memory of one process.
- `defaultGithubFetch({ source })`: a `FetchFn` that sends each call through the request budget and the call log, tagged with an `EGithubCallSource`. Give it to a client that takes a `fetchFn`.
- `withGithubRequestBudget({ store, run })` applies the budget to GitHub calls inside `run`.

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
- Map `GithubHttpError` and `GithubUserReadFailed` to your own HTTP errors.
- If `isGithubBudgetParked(failure)` returns `true`, defer the queued work without counting an attempt.
- Read the package through its entry points. Never import a deep path.

## See also

- [docs/realtime-pr-ci.md](../../docs/realtime-pr-ci.md) for the delivery design and the mailbox replay.
- [docs/architecture.md](../../docs/architecture.md) for the package boundaries.
