# Dup unifier record

## Unified

- `formatTokens` (k/m/b): tui `ui/theme.ts` and web `threads/panel/details/details-model.ts` now use `@dltech/atlas-client/crew` (`packages/client/src/crew/readout.ts`).
- `clipText` (`slice(0, limit - 1)…`): core `pr-event-block`, `loop-watch`, classifier `adjudicate`, `verdict`, `from-events` and client `pr-event-line` now use `@dltech/atlas-core` (`packages/core/src/text/clip-text.ts`).
- Shell/service name "trimmed description, else the command": plain form (tui `shellNameLabel`, `serviceNameLabel`, client rewind `shellLabelOf`) → core `shellName`; quoted form (`"name"` else `` `command` ``; client `shell-ended-line`, `service-ended-line`, `shell-lines`) → core `quotedShellName` (`packages/core/src/shells/label.ts`).
- Context window label (`200k` / `1.5M`): web `threads/data/model-options.ts` and mobile `composer/model-options.ts` now use core `contextWindowLabel` (`packages/core/src/models/context-window-label.ts`). Mobile's effort ladder and labels now come from core `EFFORT_LADDER` / `EFFORT_RUNG_LABEL`.
- Relative time: mobile `lib/relative-time.ts` (deleted) now uses client `settings/account/relative-time.ts` `relativeTime`; web `settings/data/shared/relative-time.ts` re-exports client `settings/relative-time.ts` `relativeTimeOf`.
- `oneLine` (`\s+` → space, trim): also control `session-summary`, client `session-rewind`, tui `services-model`, `rewind-model`, `transcript-peek`, quality `typescript-parser`, api `agent-tools/grep`; tui `store/sidebar-text.ts`, `sidebar/crew.tsx`, `lost-children-model.ts`, `lost-shells-model.ts`, `shells-model.ts`, web `details/crew-model.ts`, `data/processes-model.ts` and core `shells/label.ts`, `shells/fallback-shell-name.ts`, `agents/name.ts`, `agents/label.ts`, `naming/session-title.ts`, `classifier/verdict.ts` now use `@dltech/atlas-core` (`packages/core/src/text/one-line.ts`).
- `repoFullNameOf` (case-sensitive `github.com/` strip): core `assembly/rules/pr-failed-checks-lines.ts`, `plugins/github` `core/target-state.ts` (still re-exports it for `packages/github`) and web `threads/data/subscription-model.ts` (`ownerRepoOf`) now use core `repoFullNameOf` (`packages/core/src/github/pr-repo.ts`).
- Skill listing: core `skills/listing.ts` (same code as the plugin) and core `skills/suggestion.ts` (old gate/rerank classifier, no callers) are deleted; `plugins/skills/src/core/listing.ts` is the one copy and now owns `SKILL_LISTING_BUDGET_CHARS`.
- `clipText`, last copies: tui `crash-report` `clipped`, web `error-report` `truncate` (deleted; `summaryOf` calls core), web `preview-ports` and plugin services client `labelOf` clips, `packages/github` annotation `clipped`, and the clip inside core `clipCheckText` (its trim/blank wrapper stays).
- `normalizedPrRepo` (case-insensitive `github.com/` strip, then lowercase): control `postgres/postgres-subscriptions.ts` lease key now calls core instead of its inline copy.
- Skill spec/parse/validate/roots: the core `skills/` folder is gone. The api's two name checks import `SKILL_NAME_MAX_LENGTH` from `@dltech/atlas-plugin-skills/core`, the one copy. Core `yaml/` stays (core `commands/frontmatter` and `yaml/parse` use it).
- `oneLine`, last v2 copies: core `promptPreviewOf` (deleted, `promptMarkOf` calls core), core `sinkNoticeText`, client `prompt-rail` `promptPreviewOf` (deleted; mobile `transcript-rail-model` calls core), plugin web `titleOf`, tui `services.tsx` heading command.
- Code-point-safe clip (`limit` code points with `…` last, nothing at limit ≤ 0): client `transcript/tools/reading.ts` `clip` and tui `list-panel.tsx` `truncate` now use core `clipCodePoints` (`packages/core/src/text/clip-code-points.ts`).
- `atlasB64` request-body decoders in specs: web `lib/__tests__/trpc-body.ts` and mac `host/__tests__/trpc-body.ts` (deleted), web `cloud-settings` and `operator-request-dock` `bodyOf`, and 4 mobile `*-api.spec.ts` inline decoders now use `@dltech/atlas-api-router/testing` (`trpcBodyOf`, `unwrappedBodyOf`), beside the encoder in `api-router/src/atlas-b64-body.ts`.
- Skills plugin trimmed-ellipsis clip: `core/listing.ts` `truncated` and `core/suggestion-context.ts` `clipped` → one `clipped` in `plugins/skills/src/core/clipped.ts` (input trim + `maximum ≤ 1` guard).
- `isRecord` (non-null object, not an array): core `tools/parameters`, `tools/deferred-input`, `shells/fallback-shell-name`, client `tools/reading`, plugin services `core/declared`, sdk `ai-tools`, web `thread-memory`, tui `account-file`, model-runtime `vacuous-property-names` now use core `isRecord` (`packages/core/src/json/is-record.ts`).

## Ruled out (intentional divergence — do not re-investigate)

- `packages/ui/src/ai/context.tsx` `formatTokens` (`1.0M`, no billions): `packages/ui` has no Atlas imports by design, and its output differs. Folding it in is a product change, not a dedupe.
- Relative time: web/client `relativeTimeOf` (7-day weeks, years, `—` for invalid input) and prototype `new-project-repos.ts` (no week tier) differ on ages callers actually hit.
- `clip` variants `core/compaction/render-range.ts` (keeps `limit` chars), `core/web/render.ts` (trimEnd) and `client/transcript/tools/reading.ts` (code-point safe) do different jobs.
- `oneLine` in `core/memory/index-render.ts` (newlines only, no trim) does a different job from the `\s+` collapsers.
- `\s+` folders that cannot call core: `packages/db` `transaction-deadline.ts` and `packages/schedule` `text.ts` (no core dependency), `packages/ui` fixtures (no Atlas imports), `packages/github` query-count spec (no trim, test-only).
- Whitespace strippers (`\s+` → `''`): core `files/fuzzy-path-match`, ui `model-selector-groups`, api `openssh-key` remove all whitespace; a different job from `oneLine`.
- Byte formatters (tui `transfer-meter`, tui `push-text`, web `skill-format`, ui `queued-message-ops`): units, divisors and rounding all differ, so no single copy preserves every caller's output.
- Agent status labels (web `crew-panel`, client `readout` `STATE_LABEL`, client `tools/agents` `STOP_NOTE`): different vocabularies on purpose.
- Shell-name lookalikes that do a different job: web `preview-ports.ts` `labelOf` (trims the command but does not fold it, clips at 28), core `loop-watch.ts` `labelOf` (no trim, `??`, clips at 80), core `fallbackShellName` (clips at 80, feeds a schema), tui `shells.tsx` `named` (a boolean).
- `repoFullNameOf` vs core `normalizedPrRepo` (case-insensitive strip, then lowercase): different jobs (display name vs match key); folding them changes the case callers show.
- Any pair across tiers that only looks similar (`agent` retry-ledger vs `client` connection-machine).
- `atlasB64` decoders that stay: api `_lib/atlas-b64-body.ts` (Express middleware with a 400 path; the api does not depend on api-router, which is generated from it), api-router `client.spec` `decodedBody` (an independent Buffer oracle for the encoder; using the shared decoder there would make the round trip circular), api specs' `encoded` (encoders, not decoders).
- tui sidebar `cells.ts` `truncateCells`: at 1 cell it shows the first character, not `…`, so it is not `clipCodePoints`. Core `clipText` counts UTF-16 units; switching it to code points changes output for astral text.
- Duration formatters: client `format-elapsed.ts` `formatElapsed` (`0s` under 1 s, `1h 1m` past an hour) vs web `artifacts/artifact-format.ts` `formatDuration` (`900 ms`, `1.5s`, `61m 40s`, `—` for null) differ on inputs callers hit; ui `sandbox-boot-copy.ts` `formatElapsed` (seconds with one decimal) is a different job.
- `isRecord` copies that cannot call core: `apps/artifacts-host` `route-object.ts`, prototype `mcp-import.ts` and `bridge-messages.ts`, `bun-test-incremental` `global-key.ts` and `store.ts` (no core dependency); the prisma upgrade scripts under `packages/db/.agents/skills` (vendored skill files; they also check the prototype).

## Backlog (ranked)

1. Error-message extraction `e instanceof Error ? e.message : String(e)`: about 25 named copies (`messageOf`, `reasonOf`, `errorMessageOf`, `describeError` in host, pods, previews, web, tui, api, plugins) plus ~140 inline. Web `errorMessageOf` and `artifact-format.ts:33` take a fallback; check each before folding. Home: core. Split into several small PRs by package.
2. `isRecord` without `!Array.isArray` (arrays pass): client `stable-entries.ts:2`, `stream/session-log-record.ts:13`, control `session-view-codec.ts:3`, mobile `settings-store.ts:22`, model-runtime `started-usage.ts:9`, `provider-error.ts:15`. Check whether any caller can receive an array before folding into core `isRecord`. Also: model-runtime `dynamic-tools.ts:43` (narrows `JsonValue`, needs a generic) and 2 spec-local copies in core `record/**/__tests__`.
3. `plural`: client `tools/reading.ts:38` and tui `tool-created-file.tsx:38` use `toLocaleString` (`1,234`); core `pod-busy.ts:49`, web `summarise.ts:8`, tui `rewind-model.ts:182` do not. Web and tui rewind copies are identical: start there.
4. wire `upload-name.ts:15` `\s+` fold, inside a longer cleaner chain (v1 side; wire already depends on core).
5. `parseRepoInput`, identical in web and prototype `new-project-repos.ts`; no package is shared by both apps yet, so it needs a home decision.
6. Relative time, two ladders: client `relativeTime` vs client `relativeTimeOf`. Labels differ on ages callers hit, so merging them is a product call.
7. `initialsOf`: web `settings/session/initials.ts` vs mobile `drawer-content.tsx:64`. Not behaviour-preserving; needs a product call.
8. PR state → icon/label/tone tables (5 web copies plus mobile and tui): aria labels and unknown-state handling diverge.
9. UTC day `toISOString().slice(0, 10)`: pods `agent37-usage-reconcile.ts:16` `utcDayOf` and tui `threads-model.ts:68` (2 copies, low value).

## Runs

### 2026-11-19

- First run; created this file. Scanned packages/apps helpers and the UI layer.
- Unified `formatTokens` (3 byte-identical copies → client). Pinned with a client spec (moved from tui), a web `tokenStatsOf` m/b case and a tui re-export spec, all mutation-checked.

### 2026-11-20

- No open Dup unifier or abstraction-routine PRs; the only open PR (#2465) touches none of these files.
- Unified `oneLine` (5 identical copies → core `text/one-line.ts`). Pinned with a core spec plus new tui crew failure-line and lost-shells specs; mutation-checked (no newline fold, no trim).
- Added backlog item 2: inline copies that can now call core `oneLine`.
- CI: 4 tui specs red on clean main, unseen by incremental CI: `app-project-resolution` (2) and `live-pod` missed #2423 body decoding; `pr-event-entry` missed #2408 wording. Fixed here.

### 2026-11-23

- Open PRs #2667, #2658, #2620 touch none of these files.
- Unified `clip` (6 identical core/client copies → core `text/clip-text.ts`, `clipText({ text, limit })`). Truth table: same output for every length; only the limits differ, and those stay at call sites.
- Pinned with a core `clipText` spec plus boundary specs in classifier `verdict` (300), `adjudicate` (400), client `pr-event-line` (120) and `loop-watch` (300). Mutation-checked 9 ways, all restored byte for byte.
- Added backlog item 9: the remaining copies in tui, web and `packages/github`.

### 2026-11-24

- Open PRs #2801, #2800, #2789, #2749 touch none of these files.
- Backlog item 1: 8 inline `\s+` folders (6 core, 1 web, 1 tui) now call core `oneLine`. Same expression, so the truth table is identical for every input.
- Pinned with new core `shells/label` and web `processes-model` specs. Mutation-checked `oneLine` 2 ways (spaces-only fold, no trim): every caller's spec fails at least once; restored byte for byte.
- Found 6 more inline copies and the shell-name fallback family; added as backlog item 1.

### 2026-11-25

- Open PRs #2918, #2917, #2914, #2913, #2872 touch none of these files. Web `threads/data/rewind.ts` no longer exists.
- Backlog item 1: 7 inline `\s+` folders (control, client, quality, api, 3 tui) now call core `oneLine`. `trim()` before the fold (transcript-peek) gives the same output; each `slice` stays where it was.
- Pinned with new specs: client shell label trim, tui `serviceNameLabel`, api grep stderr complaint. Mutation-checked `oneLine` 2 ways (no trim, spaces-only fold): every caller spec fails at least once; restored byte for byte.

### 2026-11-26

- Open PRs #3004, #3001, #2968 touch none of these files. Web `processNameOf`/`processLabel` no longer exist.
- Backlog item 1: 6 copies of "trimmed description, else command" → core `shellName` (plain, 3 copies) and `quotedShellName` (quoted, 3 copies). `x?.trim() || y` and `x?.trim() ?? ''` + `=== ''` give the same output for every input.
- Pinned first with a client spec over all 6 quoted-name lines × 4 name shapes, a tui render case (whitespace description, multi-line command) and a tui `buildServiceRows` name case; then a core table spec.
- Mutation-checked 4 ways (no fold, untrimmed quote, unquoted fallback, blank counts as named): every caller spec fails at least once; restored byte for byte.
- Ruled out 4 lookalikes (web preview-ports, core loop-watch, `fallbackShellName`, tui `named`).
- Full tui run: 4 `composer-render` specs failed once and pass alone; not touched here.

### 2026-11-27

- Open PRs #3071, #2968 touch none of these files.
- Backlog item 2: `contextLabelOf` (web, mobile; same expression) → core `contextWindowLabel`. Mobile `EFFORT_LADDER` / `EFFORT_LABELS` → core `EFFORT_LADDER` / `EFFORT_RUNG_LABEL` (same rungs, order and words; the capitalising fallback stays in mobile). Core, not `@dltech/atlas-ui/ai/model-selector`: that subpath pulls DOM components into React Native.
- Pinned first with web and mobile context-label tables (k rounding, 999 999 → `1000k`, `1.5M`) and mobile effort label, ladder-order and `knownEffortOf` cases; then a core table spec.
- Mutation-checked 5 ways (`>` for `>=`, no M decimal, floor for k, empty mobile label map, swapped xhigh/max): each fails at least one caller spec; restored byte for byte.

### 2026-11-30

- No open PRs at claim time (#3249 is this run).
- Backlog item 2: mobile `relativeTime` → client `relativeTime` (`Date.parse(x)` and `new Date(x).getTime()` agree for every string; mobile always passes `now`). Web shared `relativeTimeOf` was byte-identical to client `relativeTimeOf` → re-export.
- Pinned first: client `relativeTimeOf` table spec, web `relativeTimeOf` + `daysUntil` spec, client `relativeTime` boundary table, mobile 14 d / 8 w boundaries (all green on main).
- Mutation-checked 7 ways (round→floor, no year tier, invalid label, week threshold, month threshold, ceil→floor, mobile `at:` key → typecheck); each fails; restored byte for byte.

### 2026-12-01

- Open PRs #3314 (READMEs), #3313, #3291, #3288 touch none of these files; #3314 claims `plugins/github/README.md`, so the plugin keeps exporting `repoFullNameOf` and its README stays true.
- Backlog item 7: 3 identical `github.com/` strippers (core rule, plugin github, web `ownerRepoOf`) → core `repoFullNameOf`. Same expression, so the truth table matches for every input.
- Pinned first: core `pr-event-block` log-command repo (prefixed, bare, other host), web bare `O/R` entry, plugin other-host case; all green on main. Then a core table spec.
- Mutation-checked 4 ways (no strip, case-insensitive strip, strip any first segment, bare repo gains host); each fails at least one spec; restored byte for byte.
- Found control's inline `normalizedPrRepo` copy; replaced backlog item 7 with it.

### 2026-12-02

- No open PRs at claim time (#3387 is this run).
- New item: core `skills/listing.ts` was the same code as plugin `skills/core/listing.ts` (formatting only); core `skills/suggestion.ts` had no callers. Deleted both core copies and their specs; the budget constant moved to the plugin.
- Pinned first: core spec's exact-output cases ported to the plugin listing spec, plus a pod spec that fills the listing to 16 KiB and no further; all green on main.
- Mutation-checked 5 ways (budget 16 000, no `trimEnd`, names-only first, blank-description summary, hook budget ×2); each fails; restored byte for byte.
- Added backlog item 1: the other dead core skill modules.

### 2026-12-03

- Open PRs #3449 (READMEs, claims core README), #3448, #3447, #3446, #3445, #3444, #3443, #3442. Only #3449 overlapped (core README line 13); its session agreed this PR makes that edit.
- Backlog item 1: deleted core `skills/{spec,parse,validate,roots}.ts`, their 3 specs and `discovery/__tests__/cloud-skill-precedence.spec.ts` (it tested only the dead `skillRootPlan`; `resolveShadowing` keeps `shadowing.spec.ts`). Only outside use: `SKILL_NAME_MAX_LENGTH` (64 in both copies) in api `skill-writes.ts` and `skills.service.ts`, now from the plugin.
- Pinned first: 64-character name accepted, 65 refused, in both api specs; green on main.
- Mutation-checked 3 ways (plugin limit 65, plugin limit 63, `>=` at both api call sites); each fails both specs; restored byte for byte.

### 2026-12-04

- Open PR #3493 (attribution bump) touches none of these files. #3494 is this run.
- Backlog item 8: 6 inline `len <= limit ? text : slice(0, limit - 1) + …` copies (tui, 2 web, plugin services, `packages/github`, core `clipCheckText`) now call core `clipText`. `len > max ? clip : text` is the same split, so the truth table matches for every input.
- Pinned first: exact-limit and limit+1 cases in every caller spec plus a new core `clipCheckText` spec; all green on main.
- Mutation-checked 5 ways (`<` for `<=`, keep `limit` chars, `...` for `…`, no trim, blank → `''`); each fails; restored byte for byte.
- harness and serve no longer exist, so backlog item 6 shrank; added item 8 (code-point-safe clips).

### 2026-12-07

- Open PR #3562 (model catalogue) touches none of these files. #3565 is this run.
- Backlog item 7: control `postgres-subscriptions.ts` `rowOf` inlined `normalizedPrRepo` (same anchored case-insensitive regex, then lowercase) → core call. Same expression, so the truth table matches for every input.
- Pinned first: a Postgres spec upserts leases for `GitHub.COM/…`, `GitLab.com/…` and `…/github.com/…` and reads back the key, then deletes by a different-case repo; green on main.
- Mutation-checked 4 ways (no lowercase, case-sensitive strip, unanchored strip, raw repo at the call site); each fails; restored byte for byte.

### 2026-12-08

- No open PRs at claim time (#3588 is this run).
- Backlog item 1 plus 4 new copies: 5 inline `\s+` → space + trim folders (core prompt marks, core sink notice, client prompt rail, plugin web title, tui service heading) now call core `oneLine`. `replaceAll` with a global regex equals `replace`, so the truth table matches for every input. Both `promptPreviewOf` exports are gone; mobile `transcript-rail-model` was the one outside caller and now calls `oneLine`.
- Pinned first: sink whitespace-only → `…` and payload-trim cases, client tab/blank-line preview, web whitespace-only title → undefined, tui heading render of a multi-line command; all green on main.
- Mutation-checked 8 ways (`oneLine` no trim, spaces-only fold; web blank check, raw tui command, sink untrimmed source, raw client, core and mobile previews); each fails; restored byte for byte.
- First `ci:local` caught the mobile caller (a `head -30` grep cut it off): grep callers without a line cap.

### 2026-12-09

- Open PRs #3602 (core messages-from-events), #3601, #3600 (models) touch none of these files. #3603 is this run.
- New item: 9 spec-side decoders of the `atlasB64` request body (web 4, mac 1, mobile 4) → `@dltech/atlas-api-router/testing`, next to the encoder it inverts. On every body a client sends (one `atlasB64` key, non-empty string) all copies agree, except mobile's `atob`, which read UTF-8 as Latin-1: a latent spec bug, now fixed.
- Pinned: client.spec already round-trips non-ASCII through an independent Buffer decoder; new decoder table spec; new mobile non-ASCII path case.
- Mutation-checked 5 ways (Latin-1 decode, extra keys allowed, never unwrap, empty text parsed, encoder without UTF-8); each fails; restored byte for byte (sha256).

### 2026-12-10

- No open PRs at claim time (#3616 is this run). Backlog item 6 is gone: tui `trpc-body.ts` no longer exists.
- Backlog item 7: client `clip` and tui list-panel `truncate` → core `clipCodePoints`. They agree for every limit ≥ 1; only tui guarded limit ≤ 0, and client always passes 72, so the guarded form serves both.
- Pinned first: client `commandLabel` 72/73-character, astral and multi-line cases; tui list-panel render of fit, cut, astral and 1-cell details; all green on main. Then a core table spec.
- Mutation-checked 6 ways (`<` for `<=`, keep `limit`, UTF-16 count, no guard, tui limit +1, client limit +1); each fails; restored byte for byte (sha256).
- A render spec cannot see the tui 0-cell guard (`clipSpans` clips the row anyway), so only the core spec pins it.

### 2026-12-11

- Open PRs #3630 (core events split), #3627 (models) touch none of these files. #3634 is this run.
- Backlog item 6: skills `truncated` (listing) and `clipped` (suggestion) → one `clipped`. They agree for every trimmed text and maximum ≥ 2; listing input is always trimmed (`skillSummaryOf`), its maximum is ≥ 96 in production, suggestion caps are 1200/800. So trim + guard serves both.
- Pinned first: listing exact cap, cap 1 and 0; suggestion state and view trim, exact cap, cap + 1 and cut-end trim; all green on main. Then a `clipped` table spec.
- Mutation-checked 5 ways (no input trim, no guard, no `trimEnd`, `<` for `<=`, view pending unclipped); each fails; restored byte for byte (sha256). The pending clip is re-clipped on read, so only the folded state shows it.
- Explore pass added backlog items 1–3 and 9 and ruled out duration formatters.

### 2026-12-14

- Open PR #3656 (codex version) touches none of these files. #3664 is this run.
- Backlog item 2: 9 byte-identical `isRecord` guards (3 core, client, plugin services, sdk, web, tui, model-runtime) → core `isRecord` in `json/is-record.ts`. Same expression, so the truth table matches for every input.
- Pinned first: array, null and scalar cases in every caller spec but sdk (no typed AI SDK tool reaches null; arrays give the same output there), plus a new model-runtime `withoutVacuousPropertyNames` spec; all green on main. Then a core table spec.
- Mutation-checked 4 ways (arrays pass, null passes, tui preferences and model-runtime subschema back to a lax check); each fails; restored byte for byte (sha256).
- `events/part-schema` and artifacts `link` copies listed last run no longer exist.
