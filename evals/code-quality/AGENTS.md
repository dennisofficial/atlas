# code-quality evals — policy rubric and data details

Read `../AGENTS.md` (evals/) first. It owns the commands, the artifact contract and the integrity rules. This file holds
the code-quality/single-responsibility details.

## Feature

- Feature id: `code-quality/single-responsibility` (registered in `../src/registry-default.ts`).
- Input: a prepared `QualityScope` from the core contract, plus the policy list. A case carries the exact production
  preparation inputs. It never carries a copied prompt.
- Output: the interpreted `QualityAssessment` list, plus the resolved model and the timing. Grading compares only
  the normalized impact / current-concern / evidence-id fields. It never compares prose, durations or episode UUIDs.

## Labelling real scopes (`eval:jev-label`, `eval:jev-publish`, `eval:jev-relabel`)

The routine "Quality: maintain Jev" labels production scopes with these commands, not with a sub-agent per
scope. All are documented in `../AGENTS.md`; this section holds what the labels mean.
- Sampling reads `quality scope assessed` joined to its `$ai_generation` by (review_id, scope_id), skips
  `code_withheld` calls and traces that already carry a review on the score definition, and takes one item
  per trace: every nudged trace, up to 20 near-miss traces, and up to 20 random traces. The inclusion
  probability is the per-trace sampling rate divided by the scopes the trace holds in that stratum, so a
  trace with three near-miss scopes weights each of them lower.
- Each item reaches both labellers blind: the path, before, after, diff, dependency context and
  `srp-label-rubric.md`, and never Jev's verdict, impact or concern. The two labellers are two model
  families, `anthropic/claude-opus-5.5` and `openai/gpt-5.5`, so agreement is not one model agreeing with
  itself.
- Agreement means equal labels and not `unsure`. A disputed impact keeps both answers in
  `impact_disputed`, and the published impact is `introduced` for a nudge and `unchanged` for a no_nudge.
  A disagreement queues the trace for a person and writes no review, because PostHog refuses to queue
  a trace that already holds one. The run's `labels.jsonl` keeps both answers either way.
- The item shape is the one `eval:jev-real` replays, with `expected_output = { notify, impact }` and
  `client_item_id` = the generation event id, so publishing the same directory twice adds nothing.
- `eval:jev-relabel` answers the same question again for the items the real dataset already holds, because
  `eval:jev-publish` skips a `client_item_id` the dataset carries. It reads the active items, labels each
  one blind from its stored request state, and plans three outcomes. An agreed item whose label changed
  gets its `expected_output` PATCHed, which PostHog stores as a new item version, and that trace review is
  updated to the new answer. A disagreed item is archived, never deleted, because a person must settle it.
  An agreed item whose label did not change is left alone. The command writes `labels.jsonl` before it
  touches PostHog, and without `--apply` it touches nothing.

## Expected labels

Each case's `expected` is either:
- `{ kind: "decided", fields: { impact, currentConcern, evidenceIds } }` — deterministic tuple comparison, or
- `{ kind: "abstain" }` — the correct behavior is an inconclusive/skipped assessment. The grader counts it as a correct
  abstention, never as decided accuracy.

Labels are drafted offline under the versioned SRP rubric. A separate reviewer verifies them blind before
`eval:label-review` accepts them. When the workflow uses reasoning agents, the reviewer sees only the sanitized
input and the rubric. The reviewer never sees the drafter's judgment or the output of the evaluated model. The
reviewer records the actual identity and model, or records honestly that the agent API exposes no model identity.
The reviewer also records the reasoning, the disagreement and the uncertainty. Such a result is machine-reviewed
evidence. It is never human ground truth, and never independently calibrated model ground truth. Expected evidence
ids are checked against the evidence that the candidate supplied. Changing a verified label creates a new dataset
version, and runs BOTH the baseline and the candidate again.

## SRP rubric (mirrors section 04 thresholds)

- New finding: currentConcern >= 0.8 AND an introduced or worsened impact >= 0.8. An evidence-specific finding also
  needs a supplied focus candidate >= 0.8. Without that candidate the finding is tracked debt, and it sends a debt
  nudge that says the mix predates the edit.
- The rubric follows the cohesive view Dennis settled on 2026-12-01: a business rule together with its own
  persistence and its own domain event is one job, while a scope carrying two independent reasons to change is
  still a mix, and pre-existing debt the edit leaves in place still counts. Labels made before 2026-11-28 kept
  the introduced-only rubric, which nudged a mix only when the edit introduced or worsened it, so that slice of
  the real dataset carries a lower nudge expectation than the current rubric. `eval:jev-relabel --apply`
  replaces those labels instead of publishing the items again.
- Resolution: concern <= 0.2 AND a confident resolved, improved or unchanged verdict (>= 0.8). A band between the two
  never resolves or reopens a finding.
- The policy thresholds live in `plugins/quality/src/policies/single-responsibility/interpret.ts`, which the quality
  plugin owns. Evals consume those thresholds through `@dltech/atlas-plugin-quality/review`. A grader never encodes them again.

## Dataset

`../datasets/code-quality/single-responsibility/` holds an empty validated skeleton today. Real cases
come from sanitized exports only. A probe or synthetic case is tagged, and is never counted as real-session volume.
Grouped splits keep the session, repository and change-family groups together. The holdout split is for promotion, not
for tuning.

## Captured-example format and scope fidelity

`eval:export-examples` reads the files that `QualityExampleSink` writes. The sink `schemaVersion` is the STRING `"1"`.
Any other value is rejected. The capture id is the sha256 name of the sink file, checked against the content, the
before and after hashes and the stored diff. Exports and candidates carry the stored SCOPE snapshot: the declaration
text, the diff, the dependency context, the evidence and the per-field redaction maps. Neither carries a reconstructed
full file. No capture timestamp exists to invent. The export schema is the numeric `1`, and the
candidate schema is the numeric `2`. Both are distinct from the sink's string version. The golden input rebuilds the
`QualityScope` from the snapshot after it re-checks the digests, the diff and the evidence-id uniqueness. The pure
production SRP policy is imported directly.

Model parity: a decision that resolves a model other than the one requested is a task execution error. It is
never graded and never promotable. `eval:compare` also requires identical enabled policy ids, batch mode and
resolved model. It exits 1 on a regression, and 2 when the runs are incomparable.

`eval:efficacy` reports impact and the explicitly named `currentConcern>=0.5` classification. It reports the actual
decision coverage and abstentions, the evidence grounding, and the fresh-episode notification from the production
ledger. Before the outputs it also prints a Weka 0-R training-mode yardstick, derived from the frozen judgments.
Accuracy that only matches that mode is not model gain. A one-repository, one-class-family pilot with no
positive or abstention denominators has undefined recall and precision. Such a pilot is insufficient for a holdout or
production enablement claim.
