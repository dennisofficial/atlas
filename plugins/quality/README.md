# @dltech/atlas-plugin-quality

The advisory code-quality review. After a successful file write or edit, the plugin asks the classifier role one set of calibrated questions per changed scope. It writes a `code-quality-reviewed` record per scope and gives the model one note per reviewed file. The plugin never blocks a write.

## Owns

- The `quality-review` afterTool hook: it asks the tool to capture the changed text, bounds the review at 1000 ms and returns the records and the finding.
- The `quality-nudge-reaction` afterTurn hook: it reports, from the log alone, how the agent reacted to each finding it was nudged about in the turn.
- The product events of the review, the findings and the nudge reactions (see Plugin contributions).
- The review engine: scope preparation, policy selection, request planning, the size bounds and the excerpt.
- The budget: one deadline for a review, with a settlement grace for a cooperative classifier.
- The review records (`code-quality-reviewed`), the finding fold and the per-file note text.
- The coverage records: a skip, a retirement or a fault, each with its reason.
- The TypeScript source adapter: scopes, diffs, evidence labels and stable scope identity.
- The default policy registry: the single-responsibility policy and its settings key.
- The single-responsibility policy itself: its descriptor, scope selection, its three questions, their
  interpretation and its coaching text. The policy is split across `src/policies/single-responsibility`.
- The question request and answer interpretation that every policy shares: `prepareQualityRequest`,
  `interpretQualityResponse` and their size bounds.
- The finding ledger: the episode table, its transitions and the fold from records.
- The indicator notice a surface draws on a reviewed tool call: `qualityNoticeOf`, `qualityNoticeLine`
  and `EQualityNoticeTone`.

## Does not own

- `ClassifierPort`, `ClassifierQuestion`, `QualityScope`, the policy types and the event schema. `@dltech/atlas-core` owns them.
- The classifier's transports, model table and credential. `@dltech/atlas-classifier` owns them.
- The switch and the policy flags in storage. The caller passes `settings(ctx)`; `apps/api` reads the session settings.
- The clock. The caller passes `clock`, and the default is `Date.now`.
- Any storage. Records reach the event log through the drafts this plugin returns.
- The transcript row itself. `@dltech/atlas-client` folds the records by call id onto the call;
  this plugin only turns that fold into a label.

## Entry points

| Import                                | Use it for                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-quality/pod`    | `qualityPodOf(options)`, the hook, the engine and the registry.            |
| `@dltech/atlas-plugin-quality/core`   | Pure data for surfaces: the policy descriptors and the indicator notice.   |
| `@dltech/atlas-plugin-quality/review` | The engine, the policies, the request and the ledger, for evals and specs. |

## Capabilities

The `./pod` entry exports the first group only. The `./review` entry exports the other groups, except the indicator, which the `./core` entry exports.

### Build a pod slot

- `qualityPodOf({ settings, budgetMs, clock })`: makes the pod slot with the `quality-review` afterTool hook. `settings(ctx)` resolves `{ enabled, policies }` for the session.
- `QUALITY_REVIEW_BUDGET_MS`: the 1000 ms budget one review gets.
- `qualityReviewHook({ ctx, options })`: the hook itself, for a caller that composes the pod differently.
- `qualityNudgeReactionHook({ ctx })`: the afterTurn hook that reports how the turn reacted to its nudges.

### Review a write

- `CodeQualityReview`: the engine. `review(args)` returns `{ records, flagged, notes, scopes, timings, language, inputTokens }`. `records` holds the review records. `flagged` holds one `{ record, entry }` for each finding that produces an advisory note. `notes` holds one `{ key, content }` per reviewed file, keyed by the workspace-relative path; the list is empty when the review missed the deadline or found nothing to tell the model. `timings` splits the scope build and the classifier calls; `inputTokens` is the classifier usage the provider reported.
- `CodeQualityReviewDeps`: the classifier, its requested model, the source adapter, the registry, the settings accessor, the clock and the deadline in milliseconds.
- `qualitySwitches({ values })`: the `enabled` switch and the boolean policy flags of a setting map.
- `QUALITY_POLICIES`, `qualityRegistry`: the default registry, which holds the single-responsibility policy.
- `createQualityRegistry({ policies })`, `QualityRegistry`: a registry over the policies you pass.
- `singleResponsibilityPolicy`: the policy itself.

### Ask the classifier and fold the findings

- `prepareQualityRequest({ scope, policies, excerpt })`: the classifier request for one scope. Pass an `excerptOf` excerpt for a scope over the bounds.
- `interpretQualityResponse({ request, scope, policies, answers })`: the `QualityAssessment` of each policy, from the classifier answers.
- `JEV_QUALITY_MODEL`: the classifier model that the question set is calibrated for.
- `applyAssessments({ previous, assessments, afterHash, scopeDeleted })`: the next findings of a scope, and the ones to notify.
- `foldQualityFindings({ records })`, `activeFindings({ findings })`, `findingId({ policyId, scopeId, episode })`: the findings of the log by scope id, the active ones, and the id of one finding.

### Bound a review

- `createQualityBudget({ signal, budgetMs, now })`: a signal that aborts with `QualityDeadlineError` at the budget, its absolute `deadlineAt` and a `dispose`.
- `settleUnderBudget({ signal, work })`, `settleReview({ budget, work, graceMs })`: settle the work as completed, deadline, aborted or failed.
- `deadlineErrorOf(signal)`: the deadline error of an aborted signal, if that is why it aborted.
- `QUALITY_SETTLEMENT_GRACE_MS`: the grace a cooperative review gets after the budget.

### Prepare the changed scopes

- `prepareQualityScopes({ change, projectDirectory, workspaceNamespace, previousScopes })`: the changed scopes of one captured file, plus the diagnostics that stopped a scope.
- `MAX_STATE_AND_LONGEST_QUESTION_BYTES`, `MAX_STATE_AND_ALL_QUESTIONS_BYTES`: the request bounds, derived
  from Jev's default 32k-per-question and 64k-per-request limits; a scope inside them is sent whole, and one
  over them is requested again as an `excerptOf` excerpt.
- `excerptOf({ scope, contextLines })`, `QualityScopeExcerpt`: the changed lines with context, the member
  outline and a trimmed evidence list, sized by `MAX_EXCERPT_LINES` and `MAX_OUTLINE_ENTRIES`.
- `QualitySourceAdapter`: the one method the engine calls to get the scopes of a change.
- `captureText`, `makeChange`, `captureUnavailableFault`: text capture with its diagnostics.
- `parseQualitySource`, `scriptKindForPath`, `hashScopeText`, `renderScopeDiff`: the parser helpers.
- `MAX_QUALITY_PARSE_CACHE_ENTRIES`, `MAX_QUALITY_PARSE_CACHE_BYTES`, `qualityParseCacheStats`,
  `clearQualityParseCache`: the parse cache, bounded by entries and source bytes. It is keyed by the content and the script kind, so the parse of one write's text serves the next review.

### Read a review back

- `qualityReviewsOf(event)`: the review records of one event, standalone or on a tool result.

### Draw the indicator (the `./core` entry)

- `QUALITY_POLICY_DESCRIPTORS`: `id`, `version`, `title`, `description`, `settingKey` and
  `defaultEnabled` for each policy, with no engine behind them.
- `qualityNoticeOf(reviews)`, `qualityNoticeLine(notice)`, `EQualityNoticeTone`, `QualityNotice` and
  `QualityNoticeLine`: the one-line indicator a tool row draws, and the failure wording for a review
  that missed its budget or could not decide.

The `./core` entry also holds `qualityNotifiedView`, a host view that says whether any review record carries a notified finding, so the nudge-reaction hook reads `ctx.history()` only once a nudge exists. Register it in the plugin's `hostViews`; without it the nudge-reaction hook reports nothing. The `./core` entry imports `@dltech/atlas-core` and the policy modules only. It has no engine and
no TypeScript compiler.

## Plugin contributions

### Pod tier (`qualityPodOf`)

| Kind | Name                     | What it adds                                                                          |
| ---- | ------------------------ | ------------------------------------------------------------------------------------- |
| Hook | `quality-review`         | afterTool, observe stage, nudge 20. Captures the changed text, then records a review. |
| Hook | `quality-nudge-reaction` | afterTurn, observe stage, nudge 20. Reports how the turn reacted to each nudge.       |

The hooks send product events through `ctx.analytics` with ids, enums, numbers and booleans only. Each one asks the host for hashed links: `session_hash`, `thread_hash` (the first 16 hex characters of the SHA-256 of the id) and `thread_kind` (`main`, `sub_agent`, `teammate`). One `review_id` per tool call links its events: the first 32 hex characters of the SHA-256 of the call id, derived again from the log, so a hook re-run or a pod restart reports the same id. The "Jev quality" PostHog dashboard reads them: https://us.posthog.com/project/411591/dashboard/2407147.
- `quality scope assessed`: one event per scored scope and policy, with `review_id`, `scope_id`, `policy_id`, `policy_version`, `scope_kind`, `change_kind` (`created` or `edited`), `language`, `extension`, `scope_lines`, `scope_bytes`, `diff_lines`, `request_bytes`, `concern_score`, `impact`, `impact_confidence`, `focus_confident`, `transition`, `verdict`, `near_miss`, `concern_threshold`, `impact_threshold`, `deadline_missed` and `classifier_ms`. The verdict is `nudged` (introduced and notified now), `debt_nudged` (pre-existing debt notified now), `repeat` (introduced on a finding already notified in this episode), `tracked_debt` (pre-existing debt not notified), `near_miss` (not nudged, and a concern of 0.5 or more), `clean` or `inconclusive`. `nudge_kind` (`new` or `debt`) is present only on the scope the review nudged.
- `quality review completed`: `review_id`, `status`, `skip_reason`, `skip_reasons`, `policy_ids`, `policies` (`policy_id`, `verdict`, `max_concern`), `files`, `notified`, `nudge_kind` (the kinds the review sent, `new` and/or `debt`; absent when it nudged nothing), `tool`, `scopes_total`, `scopes_selected`, `extensions`, `classifier_model`, `classifier_provider`, `scope_build_ms`, `classifier_ms`, `total_ms`, `input_tokens`, `language` and `first_review_in_session`.
- `quality review unavailable`: `classifier_off`, `setting_off` or `bash_write`, once per session and reason. `bash_write` means a `bash` command writes a file in the workspace (a redirect, a heredoc, `sed -i`, `cp` and the other writes the core command reader sees); the review never sees that write, so it is only counted. The claim lives in the pod's memory, so a restart can report the same reason once more.
- `$ai_generation`: one PostHog LLM-analytics event per classifier call, with `$ai_trace_id` set to the review id, the request state and the answers as `$ai_input` and `$ai_output_choices`, the tokens, `$ai_latency`, the costs, `review_id`, `scope_id`, `policy_ids`, `path`, `line_start`, `line_end` and `code_withheld` (`null` or `secret`). When the path or the code trips the secret filter, the event keeps its metadata and drops both payloads.
- `quality finding resolved` and `quality finding closed`: `review_id`, `policy_id`, `steps_after_nudge` and `turns_after_nudge`. `resolved` means the classifier saw the problem go away. `closed` means a nudged finding ended because a later write removed its scope (deleted, moved or renamed with a changed body), so the log cannot tell a fix from a move.
- `quality nudge reaction`: once per finding nudged in the turn, at the end of it. `reaction` is `fixed` (the finding resolved or closed later in the turn), `edited_still_flagged` (a later review in the turn assessed the same scope and the finding stayed active) or `untouched` (no later write to the scope in the turn). `mentioned_in_reply` is true when the agent's text after the nudge names the scope or the policy title, case aside; the pod compares the text and sends none. It also carries `finding_id`, `episode`, `nudge_kind` (the kind of the nudge that notified the finding, `new` or `debt`), `concern_at_nudge`, `concern_at_end`, `review_id`, `policy_id` and the counts. One event per `finding_id` and `episode`, so a finding nudged once and written again never gets a second one. It measures usefulness, not precision.

The hook asks for captured text only for a call with the `write` effect, while the classifier is on and the `quality.enabled` setting is true. When it asks for nothing, the tool captures nothing.

The hook returns the records as drafts, and each note as a `context-loaded` under the slot `quality-review`, keyed by the reviewed file path. A later review of the same file replaces its note; a review that finds nothing left to say about a file writes an empty note for that key, so the earlier note leaves the prompt. A file whose earlier note is current and whose review found a new problem keeps the note: one finding is told once. A scope that introduces a mix and one that already mixed independently changing responsibilities both produce a note, once per finding episode. The second kind of note says the mix predates the edit, so the model does not read it as a fault in its change.

## Usage

```ts
import { qualityPodOf } from '@dltech/atlas-plugin-quality/pod'

const qualityPod = qualityPodOf({
  settings: async (ctx) => await qualitySettings.settings(ctx.sessionId),
})
```

## Rules

- The workspace namespace is the `projectDirectory` of the after-tool hook. The plugin runs no `git` command, and a directory outside a repository is still reviewed.
- The review is advisory. It never blocks, reverts or retries a write. A skipped, late or inconclusive review says nothing to the model.
- A late review still writes its records, so the ledger stays complete, and it gives the model no finding.
- A sub-agent and a teammate get the same afterTool hooks as the main agent, so their writes are reviewed too. No extra wiring is necessary.
- The parse cache only skips work. A cached parse gives the same scopes as a fresh one, and a miss costs time only.
- The hook budget is 5 s, above the 1 s review deadline, so the hook returns its own deadline record.
- Import `@dltech/atlas-plugin-quality/pod` in the pod only. It imports `@dltech/atlas-agent`, `@dltech/atlas-core`, `@dltech/atlas-plugin-sdk`, `typescript`, `node:path` and `node:crypto`. The split guard forbids `@dltech/atlas-host`, `@dltech/atlas-classifier`, `@dltech/atlas-models` and `@dltech/atlas-credentials` in the plugin.
- `@dltech/atlas-plugin-quality/core` stays pure: `@dltech/atlas-core` and the policy modules only.
  A surface, a settings page or the agent's config may import it; nothing else in the engine is public
  to them.
- Evals import the plugin through `@dltech/atlas-plugin-quality/review` only.

## See also

- [`docs/slices/jev-quality.md`](../../docs/slices/jev-quality.md) explains the design and the state it dropped.
- [`packages/core/src/quality`](../../packages/core/src/quality) holds the shared types and the record schema.
