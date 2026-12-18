# @dltech/atlas-plugin-github

Subscribe a thread to a GitHub pull request or workflow run, so the events reach the thread as notices. The plugin holds the two providers, the target parsers, the presentation and the `subscription` tool.

## Owns

- The providers `github.pull-request` and `github.workflow-run`, and the labels that the `subscription` tool shows for them.
- `parseTargetInput` and `parseRunTargetInput`: the pull request and the run references that a caller can pass.
- The pull request notice list: a subscription delivers every notice, with no filter.
- The `subscription` tool: `subscribe`, `unsubscribe` and `list`.
- The `subscriptions` view fold for GitHub rows.
- The policy hook that denies a `bash` call which watches or polls CI.
- The control hook that records the tracking targets of a pushed branch.
- `githubIdentityLookup`: the git author name and email for a GitHub token.
- The one rule for how a pull request shows on a surface: its glyph, its tone, its state word,
  its conflicts, its checks and its auto-merge marker.

## Does not own

- Subscription storage and delivery. The subscription plane in `packages/control` owns them, and the `PodSubscriptions` port carries them.
- GitHub webhook intake and the pull request state. `@dltech/atlas-github` owns both.
- The `bash` tool. `apps/api` owns it (`apps/api/src/agent/agent-tools/bash.ts`).
- The card that shows a subscription. Each client draws it from the subscription view.

## Entry points

| Import                                | Use it for                                                                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-github/core`    | The providers, `parseTargetInput`, `parseRunTargetInput`, the presenters and the `subscriptions` fold.                                       |
| `@dltech/atlas-plugin-github/pod`     | `githubPod`: the `subscription` tool, the CI hook, the prompt fragment and `githubIdentityLookup`.                                           |
| `@dltech/atlas-plugin-github/control` | `githubControl`, `trackingTargetHook` and `TRACKING_TARGET_TTL_MS`: the hook that records the tracking targets, and the time one stays live. |
| `@dltech/atlas-plugin-github/client`  | `githubClient`: the client hook for the `subscription-*` events.                                                                             |

## Capabilities

### Read a target

- `GITHUB_PROVIDER` and `GITHUB_RUN_PROVIDER`: the two provider names.
- `parseTargetInput(raw)`: reads `#123`, `owner/repo#123`, a pull request URL, or a blank string for the pull request of the project directory.
- `labelOf(target)` and `runLabelOf(target)`: the short label that the tool and a surface show for a pull request or a run.
- `parseRunTargetInput(raw)`: reads `#<run id>`, `owner/repo#<run id>`, a run URL, `[owner/repo#]<workflow>@<branch>`, or a blank string for the newest run of this push. A bare workflow file with an extension, such as `deploy.yml`, selects that workflow on the branch of the checkout. A bare name with no extension is refused. In `<workflow>@<branch>`, a name with no extension gets `.yml`. A selector may name its repository first, separated by `#`, by whitespace, or by `/` when what follows is a workflow file: `HannibalAI/lotus-maintainer#Migrate production@main`, `trycompai/comp-v2 Deploy@main`, `dennisofficial/atlas/ci.yml@main`. The repo goes on the selector as an optional `repo`, and the resolver takes it instead of the project directory's repository. A selector waits for one run: the first completed, not cancelled run of that workflow on that branch that covers the branch tip when the agent subscribes, and the pod refuses one whose workflow the repository does not have (`noWorkflowError` names the ones it does). Then the subscription ends. The pod pins the tip as the selector's `sha` and `committedAt`, and a selector that stores neither is a legacy row that waits for the first later run. `runTargetOfSelector`, `runSelectorOf` and `runTargetKey` write and read `#workflow:<workflow>@<branch>@<sha>@<committedAt epoch ms>`; `noCommitError` is the refusal when the branch has no readable commit.
- A blank run target with no run for the pushed commit is refused and points at
  `<workflow>@<branch>`.
- `pullRequestStateOf({ target, pull })` and `runStateOf({ target, run, failedJobs })`: read a
  target's current phase from a GitHub response, so a subscription made on an already finished
  target gets its final notice at once.
- `pullRequestSnapshotOf(input)` and `runSnapshotOf(jobs)`: the facts a subscribe result shows
  about an open target, and the notice that comes next. `missingRequired` names the required checks
  that have not reported yet, so the snapshot counts them as running. `reviewDecisionOf(reviews)`
  reads the latest review of each reviewer.

### Draw a pull request

- `pullRequestDisplayOf(facts)`: one pull request as every surface draws it. The facts are
  `{ state, checks, checksState, mergeable, mergeQueued, autoMerge }`, where `checks` is
  `{ running, passed, failed, expected? }` or null. The answer holds `glyph`
  (`open`, `draft`, `merged`, `closed`), `tone` (`open`, `draft`, `merged`, `closed`, `queued`,
  `unknown`; `draft` and `unknown` are the muted tone), `stateWord`, `conflict`, `autoMerge` (the
  marker shows), `settled`, and `checks` as a tally, `EChecksSummary.None` or
  `EChecksSummary.Unknown`. Web, the Mac app and the iOS app read this one rule, so an icon, a
  colour or a tally cannot drift between them.
- `pullRequestChecksTallyOf(facts)`, `pullRequestHasConflicts(facts)`,
  `pullRequestIsSettled(facts)`, `isChecksTally(checks)`: one answer each, for a caller that needs
  only that part.

### Describe a subscription

- `githubPresenters`: the title, icon and tone of a subscription row for each provider.
- `foldSubscriptions(state, event)` and `subscriptionsOfEvents(events)`: the `subscriptions` view
  state of a thread, for every provider in its events.

### Call the subscription tool

`subscription` takes one `action`:

| Action        | Needs            | What it does                                                             |
| ------------- | ---------------- | ------------------------------------------------------------------------ |
| `subscribe`   | `provider`       | Subscribe the thread. Also takes `target`.                               |
| `unsubscribe` | `subscriptionId` | End one subscription.                                                    |
| `list`        | nothing          | Show each subscription and the providers that a thread can subscribe to. |

`target` is a pull request reference or a workflow run reference. Leave it out when the provider
works the target out from the session. A blank `github.workflow-run` target names the newest run
of the pushed commit. A target that already reached its end (a merged or closed pull request, a
finished run) gets its final notice at once, the subscription ends, and the reply names that state. Every
`github.workflow-run` subscription ends after its one notice, whether it names a run or a selector. A
`github.pull-request` subscription delivers every notice, and its reply lists them.

### Refuse a CI watch

- `ciWatchIntent({ command })`: says whether a shell command watches or polls a pull request or a run, and which one.

## Plugin contributions

### Pod tier (`githubPod`)

| Kind       | Name                                 | What it adds                                                                                                                                                                                                                    |
| ---------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool       | `subscription`                       | Subscribes the thread to a provider, unsubscribes one, or lists the subscriptions.                                                                                                                                              |
| Hook       | `github-block-ci-watch` (beforeTool) | Denies a `bash` command that watches or polls CI. The refusal names the subscription that makes the wait unnecessary.                                                                                                           |
| Prompt     | `github.ci-feed`                     | Directs the main thread to subscribe to `github.pull-request` after each push or PR creation. Use `github.workflow-run` for one run. Assign each actionable round to a fresh `ci` sub-agent. See `references/subscriptions.md`. |
| Child deny | `subscription`                       | A sub-agent cannot subscribe.                                                                                                                                                                                                   |

### Core tier (`githubCoreSlots`)

`githubCoreSlots` declares no events, no views and no commands. The core functions above are exported for a caller that composes them itself.

### Control tier (`githubControl`)

| Kind | Name                      | What it adds                                                                                 |
| ---- | ------------------------- | -------------------------------------------------------------------------------------------- |
| Hook | `github-tracking-targets` | Applies to `branches-observed` and records each worked head as a tracking target for 7 days. |

### Client tier (`githubClient`)

| Kind | Name                   | What it adds                                             |
| ---- | ---------------------- | -------------------------------------------------------- |
| Hook | `github-subscriptions` | Applies to each event whose type starts `subscription-`. |

## Usage

```ts
import { githubControl } from '@dltech/atlas-plugin-github/control'
import { githubCoreSlots } from '@dltech/atlas-plugin-github/core'
import { githubPod } from '@dltech/atlas-plugin-github/pod'
import { definePlugin } from '@dltech/atlas-plugin-sdk'

definePlugin({
  name: 'github',
  ...githubCoreSlots,
  pod: githubPod,
  control: githubControl,
  client: { hooks: [] },
  transport: 'stream',
})
```

## Rules

- Nothing about a pull request reaches a thread until the thread subscribes. The notice wakes the thread; the thread does not poll.
- Do not read CI in a loop. Write `gh pr checks` once without `--watch`, or end the turn and wait for the notice.
- Import `@dltech/atlas-plugin-github/pod` in the pod only. The hook reads the checkout and runs commands.
- A pull request target is `{ repo, number }`. A workflow run target is `{ kind: 'run', repo, runId }` or `{ kind: 'selector', repo, workflow, branch }`. The `repo` field holds `github.com/<owner>/<repo>` in lowercase. `targetOf` and `runTargetOf` lowercase the field.

## See also

- [The v2 package map](../../docs/decisions/0019-v2-package-map.md)
- [`packages/plugin-sdk/src/slots.ts`](../../packages/plugin-sdk/src/slots.ts)
