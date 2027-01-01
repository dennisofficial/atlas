# Dup unifier record

## Backlog (ranked)

1. Bug, needs a behavior change (report it, do not fold it in silently): whether a skill file `isText` depends on who wrote it. API `skills.service` uses wire `SKILL_TEXT_EXTENSIONS`; agent `config/skill-writes` has its own list. `rb go rs mjs cjs xml svg` are text only by API, `markdown csv sql` only by agent; web and mobile open the editor from `isText`. The agent's `pathProblem` also accepts a segment with surrounding whitespace, which the API refuses. The plugin's `generate-skills` holds a third list.
2. Bug, needs a behavior change (report it): SDK `isPathInside` refuses every child of a root that ends in `/`. `fileTools({ root: '/etc/' })` refuses each absolute path (`AgentFileSystemAdapter` does not normalize its root), and root `/` refuses them in `LocalFileSystemPort` too. `sandbox/files-adapter` `insideOf` accepts such a root, so it stays separate until this is fixed.
3. `mergeWithdrawnIntoDraft`: web `sessions/data/queued-messages`, tui `use-pending-take-back` and mobile `thread/session/staged-send` (`mergeIntoDraft`) are the same expression → `client/session`.
4. Agent `config/cloud-config-{personal,group,project}`: the same 250-line client three times. Only tables, owner column, id prefixes, the personal path rule and the lazy group lookup differ (personal secrets get `usec_` here and `sec_` in the API). Build it on the API's `access-grant-tables`, moved to `_lib`; `src/agent` must not import `src/api`. Also needs rows by name and by path, and settings.
   - The six secret and file-mount CRUD services (personal, project, group) next, on the same tables: they add `reveal`, sorted lists and `upsert`.
5. Dialog copy (replace pod, pod restart, `No project`) repeated in web, mobile and tui; client already holds `NO_PROJECT_NAME`.
6. Operator-answer refusal adapter (`answerRefusalOf` over `httpStatusOf` and `detailsOf`) in web, mobile and tui. Needs an owner: neither client nor the plugin depends on api-router.
7. Use core `messageOf` for remaining exact copies: api (about 20), sdk, tools, sandbox, pods, protocol, classifier, web (`threads/data/message-of` and 5 more), mobile, commands, models, github, trigger, model-runtime, observability, client `device-login`, mac `src/host`. All depend on core. `previews`, `ui` and `bun-test-incremental` do not. `apps/artifacts-host` depends on core now, so recheck its `ai-env` copy and its `isRecord` in `route-object.ts`.
8. Unknown → record or `undefined`. Same output, arrays refused: plugins mcp `asRecord` and web `recordOf`, sdk `event-policy-nested-values` and `tool-parts/title`, protocol `conformance/mcp-request`; mobile `dismiss-payload` copies the object. Arrays pass in core `rewind-shell-occurrences` and agent `loop-guard` (same expression as each other). Needs one core helper next to `isRecord`; do not merge the two groups without checking inputs.
9. Array-accepting object checks: client `stable-entries`, `session-log-record`, control `session-view-codec`, mobile `settings-store`, model-runtime `started-usage`, `provider-error`. Do not switch to `isRecord` without checking inputs. Also check `dynamic-tools` (generic) and core `record` specs.
10. Host `holder/record` `boundedCapture` and `bounded`: both abort on timeout, return failures and clear timers. Keep success payloads, deadlines and synchronous throws intact.
11. Abortable sleeps: host `holder/timer-sleep`, `archive-stop-read`, agent `loop/retry-ledger`. Preserve timer injection. Check synchronous timers (`let` vs `const`).
12. `plural`: web `summarise` and tui `rewind-model` match. Compare core `pod-busy`; client `tools/reading` and tui `tool-created-file` localize numbers.
13. Tui `the request failed` fallback: `accounts-api`, `account/use-sign-in`, `account/browser-sign-in`, `use-github-connect` agree with each other.
14. Wire `upload-name.ts:15` whitespace fold within a cleaner chain (v1 only).
15. `parseRepoInput` in web and prototype `new-project-repos` needs a shared home.
16. PR state → icon/label/tone: web `panel/details/pull-request-row` `STATE_ICON` still maps raw state by hand; web `thread-pr-presentation` and mobile already use `pullRequestDisplayOf`. Differences: labels (`Open` vs `Pull request open`), queued is not in its label, draft tone (`text-pr-draft` vs muted), upper-case state. Web `shell-status-icon` and `EThreadStatus` are a session status, not a PR state.
17. UTC day `toISOString().slice(0, 10)`: pods `agent37-usage-reconcile` and tui `threads-model`.
18. Product decisions: client `relativeTime` vs `relativeTimeOf` and web vs mobile `initialsOf` produce different labels.
19. Plugin refusal wrappers `crewRefusal`, `sessionsRefusal`, `routineRefusal`, `memoryRefusal` (and artifacts inline) are the same `{ ok: false, reason: messageOf(error) }`; a plugin-sdk helper could serve all. Low value.
20. Product decision: `mergeClean` from GitHub's `mergeable_state`. `packages/github` `mergeCleanOf` (webhook fill) accepts `clean` and `has_hooks`; core `mergeabilitySampleOfPayload` and `mergeabilitySampleOfRest` (poll) accept only `clean`. The same PR in `has_hooks` can read mergeable or not by path. Looks like a bug, but a fix changes behavior.
21. Containment through `relative` (`..`, `../`, or absolute means outside): SDK `workspace-files` `workspaceEntry` and `prebuilt/bash` `workdirOf`, api `files-checkout` `resolveInside`. Same check, three failure shapes. It accepts a root of `/` and a relative root, so it is not `isPathInside`; fix item 2 first.
22. Possible bug, needs a behavior change (report it): core `TRANSITIONAL_STATUSES` holds `waking starting stopping`; pods `TRANSIENT_STATUSES` adds `provisioning updating restarting`. If the webhook that ends one of those three is lost, `sandboxStatusIsStale` never asks for a new read.
23. `FAILED_STATUSES` (`failed`, `error`): core `pod-power` and pods `agent37-provider-failure` hold the same set. Low value.
24. Possible race, needs a behavior change (report it): trigger `pod-keep-warm-graph` `settled` stores `sleeping`, then closes the run by pod session at `Date.now()` even when the write was refused as older. Pods `applySandboxStatus` closes by instance, only when the write applied. Same job, but it is not a drop-in: a refused write behaves differently.
25. Pod hooks, web vs mobile: `use-pod-resize-request` (identical but for an optional `timeoutMs`), `use-pod-metrics` (same feed and backoff), `use-pod-power` (error detection differs per surface; keep it a parameter). Home: `packages/session-details`, which has no `react` dependency yet; mobile has no spec for them. Decide on the dependency or extract pure feeds.
26. Session ownership guard (`session not found`): api `sessions.service`, `session-browser.service`, `session-drafts.service`, `diagram-repair.service`. The readable rule differs (archived or not). From a scan, not checked line by line.
27. Artifact data rules (key length, 1 MiB value cap): `apps/artifacts-host` `data-store` and api `artifact-data.service`. Status codes and list order differ. From a scan, not checked line by line.
28. Product decision: `extensionOf` has five copies with three rules for dotfiles and dots in directories (skills plugin ×2 and its script, `packages/artifacts`, mobile `context-model`).
29. Tui `entry-view` and its blocks word the same notices as client `entryNoticeOf` (`Atlas noticed — ` is an exact copy; compare the summary title before reuse).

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
- `isRecord` copies that cannot call core: prototype `mcp-import.ts` and `bridge-messages.ts`, `bun-test-incremental` `global-key.ts` and `store.ts` (no core dependency); the prisma upgrade scripts under `packages/db/.agents/skills` (vendored skill files; they also check the prototype).
- Fixed fallbacks vs `messageOf`: the four TUI request paths above, `use-replace-pod` and `use-session-composer` use specific copy for non-errors. Web `threads/data/message-of` `messageOfFailure` uses `Request failed` for non-errors and empty messages. GitHub `github-request-budget` includes the error name.
- `until-aborted` races work, not a timer. Agent `intake/wait-for-input` rejects on abort instead of resolving.
- Plugin github `target-state` `pullRequestStateOf`: returns a subscription phase, summary and notice, not a PR state; the shared name is a coincidence.
- Agent `config/skill-writes` `storeFile` vs api `revisioned-files`: same guarded write, but the agent returns `{ ok: false, reason, current }` with its own wording and `src/agent` must not import `src/api`.
- SDK `sandbox/ports/uid-worker` `insideOf`, `nearestExisting` and `symlinkChain`: the script is a string run by a separate unprivileged process, so it cannot import the shared code.
- `nearestExisting` in daemon `ops/git/discover` starts at the parent and never returns the path itself; SDK `local-files` starts at the path.
- Transcript notices each surface words itself: sandbox wake (web keeps the entry and decides at render; mobile resolves `wakeRowViewOf` in the mapper), and `AgentEnded`, `AgentReported`, `TldrWritten` and `OperatorRequest` (web has other rows for them; mobile shows a notice). `emptyNote`, `contexts` and the pod-size action are web only. The tui draws from the entry, with its own blocks.
- `ENoticeTone` in core (`Info`, `Success`, `Warn`, `Done`: tui toasts) and in `packages/ui` (no Atlas imports) are not the client enum.
- Agent37 status checks that are not the asleep pair: pods `pod-keep-warm`, `pod-keep-warm-run` and trigger `pod-keep-warm-graph` want `sleeping` only (specs refuse `stopped`); pods `ENDED_STATUSES` (`stopped`, `failed`, `deleting`, `deleted`) ends a daemon wait; `PHASE_OF_SANDBOX_STATUS` counts `deleted` as asleep for display; `session-details` `podAsleepOf` reads the power phase.

## Unified (caller details in runs)

- Core: `clipText`, `clipCodePoints`, `oneLine`, `shellName`, `quotedShellName`, `contextWindowLabel`, effort ladder and labels, `repoFullNameOf`, `normalizedPrRepo`, `isRecord`.
- Client: crew `formatTokens`, account `relativeTime` for mobile, settings `relativeTimeOf` for web, transcript `entryNoticeOf` and `ENoticeTone` for web and mobile.
- Skills plugin: listing, spec, parser, validation, roots, name and budget constants, trimmed `clipped`.
- API router testing: `trpcBodyOf`, `unwrappedBodyOf` for web, Mac and mobile.
- Core `messageOf`: assembly, find, host (all of `packages/host/src`), agent (all of `packages/agent/src`), daemon (all of `apps/daemon/src`), all plugins, TUI via re-export.
- GitHub PR state: core `pullStateOfSample`; `packages/github` `pullRequestStateOf` is the one REST adapter.
- Api `cloud/revisioned-files`: path check, content and hash check, and the `baseRevision` conflict rule for user files and skill files.
- SDK `path-inside` `isPathInside`: skills, instructions, `AgentFileSystemAdapter`, `LocalFileSystemPort`.
- Core `sandboxStatusIsAsleep` (`sleeping`, `stopped`, never `deleted`): core, pods and api. Pods `agent37EnteredStatusAtMsOf` is the one reader of `slept_at` as an entry time.
- Pods `applySandboxStatus`: stores a reported status, then closes or reopens the sandbox run. Api webhook and status refresh.
- Api `access-grants/access-grant-tables`: the one place that names the grant, secret and file tables of a scope. List, save, remove, move a member, move a grant and pick a member's grant each exist once on top of it.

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

### 2026-12-15

- #3694 claimed the TUI files. #3690 owned the core README; no overlap with the other open PRs.
- Backlog 1: moved `app-next-support`'s `messageOf` to a dependency-free TUI module. All 19 copies (17 named, 2 inline) used the same expression. Six fixed fallback paths stay separate.
- Pinned the helper, boot frame, file menu and project-list rejection before the move. The existing multipart failure test covers an inline copy.
- Mutations: always stringify → 5 failures; trust any `message` field → 2 failures. Each changed test failed. Restored by SHA-256.

### 2026-12-16

- #3725 claimed backlog 1. No earlier overlap. Agreed to share the core README with the hook routine (separate sections).
- Seven identical expressions → core `messageOf`. Caller prefixes and fallbacks stay local.
- Pinned object throws in assembly, invalid regex, failed version read, permanent append failure and attachment/picture warnings. Existing TUI tests cover the re-export.
- Always stringify → 7 failures; trust any `message` field → 3. Each changed test failed. SHA-256 matched after each restore. All 42 focused tests passed before and after.
- Added storage deadlines and abortable sleeps to the backlog.

### 2026-12-17

- Open PRs #3759, #3749, #3724, #3722 (version bumps) touch none of these files. #3763 is this run.
- Backlog 1: the last 14 host copies (9 named, 5 inline, incl. `command-failure` `reasonOf`) → core `messageOf`. Same expression, so the truth table matches for every input.
- Pinned 13 sites first with an Error case (no `Error:` prefix) and an object-with-`message` case (`[object Object]`); green on main. Each site's local copy mutated 2 ways failed its spec; restored by SHA-256.
- `child-run` `settleFailure` is not pinned: only a throwing `driveLifecycle` reaches it, with no seam. Core spec covers the expression.
- After the move, core `messageOf` always-stringify → 17 failures, trust-`message` → 15; every site fails both. Restored by SHA-256.
- Kept touched specs at 300 lines or under (moved the upload case to `message-files`, folded `pod-control` into `it.each`).

### 2026-12-18

- Open PRs #3794, #3785, #3759, #3724 (version bumps) touch none of these files. #3798 is this run.
- Backlog 1: the 6 agent copies (3 named, `budget` `detailOf`, `recorded-failures` inline, `step-attempt` export used by `retrying-step`) → core `messageOf`. Same expression, so the truth table matches for every input.
- Pinned 6 sites first with an Error case (no `Error:` prefix) and an object-with-`message` case (`[object Object]`); new `recorded-failures` spec. Green on main.
- Each local copy mutated to `String(error)` / `JSON.stringify`: all 14 affected cases failed; restored by SHA-256.
- After the move, core always-stringify → 8 failures, trust-`message` → 6; every site fails both. Restored by SHA-256.
- `bunx biome check src` in agent has pre-existing `noConfusingVoidType` errors on main (`intake-wake-scheduler`); touched files are clean.

### 2026-12-21

- No open PRs at claim time (#3844 is this run).
- Backlog 1: the 9 daemon copies (6 named, 3 inline: startup, watch, previews start) → core `messageOf`. Same expression, so the truth table matches for every input.
- Pinned 7 sites first: new `spawn-failure-messages` spec (git cwd, missing git, missing shell, service log ENOTDIR, missing cloudflared on ensure and stored-token start), exact startup stderr line, `ENOENT: ` prefix in `managed`. Green on main.
- Each local copy mutated to `String(error)`: every pinned site's spec failed; restored by SHA-256.
- After the move, core always-stringify → 8 failures across the 3 specs. Restored by SHA-256.
- Not pinned: watch `reportWatchFailure` and the tunnel restart catch (log-only, no seam). Core spec covers the expression.

### 2026-12-22

- Open PRs #3862 (READMEs, none of these plugins), #3861 (control), #3859 (model-runtime) touch none of these files. #3864 is this run.
- Backlog 1: the 7 copies in plugins crew (4: `outcome`, `worktree-plan`, `exit-worktree`, inline `worktree-list`), sessions, routines and memory `outcome` → core `messageOf`. Same expression, so the truth table matches for every input.
- Pinned first: new crew `port-failures` spec (7 tool paths × Error and object-with-`message` throws), object-throw cases in sessions, routines and memory, memory stale-revision reason made exact. Green on main.
- All 7 local copies mutated to `String(error)` → 14 failures; to trust any `message` field → 10; every site fails both. Restored by SHA-256.
- After the move, core always-stringify → 14 failures, trust-`message` → 10. Restored by SHA-256.

### 2026-12-23

- Open PRs #3881, #3873, #3870 (version bumps) touch none of these files. #3885 is this run.
- Backlog 1: the last 10 plugin copies (mcp, instructions, services ×3, web ×2, artifacts, skills ×2) plus a new host copy in `files-ready-gate` (#3770) → core `messageOf`. Same expression, so the truth table matches for every input.
- Pinned every copy first with an Error and an object-with-`message` throw; green on the old code. Exception: services `declared` only sees Bun's YAML `SyntaxError`, so it has the Error case alone.
- Core `messageOf` had no spec of its own (earlier entries said it did); added a table spec.
- After the move, core always-stringify → 16 failures, trust-`message` → 13; every site fails both (`declared` the first). Two more mutations cover the non-error rows and the second call site in `expose` and `suggestion-hook`. Restored by SHA-256.
- Added backlog item 2 (`recordOf` / `asRecord`).

### 2026-12-24

- Open PRs #3905, #3904, #3903 and the version bumps touch none of these files. #3906 is this run.
- New item: 4 mappers from GitHub's `state`, `draft`, `merged_at` to a PR state. Sweeper `pullStateOf` checked `merged_at` first, so it differed only on input GitHub does not send (open with `merged_at`, unknown state). It and `pullSampleOfRest` now go through `pullRequestStateOf` → core.
- Deleted `payloadFieldsOf` (no production caller) with its types and spec cases.
- Pinned first, green on the old code: core state table, closed and merged drafts in the mapping spec, REST samples, and which head pulls the sweeper tracks.
- Mutation-checked 12 ways (5 core, 2 adapter, 1 sample, 4 sweeper); every new case fails at least once. Restored by SHA-256.
- Sharpened backlog item 10 and added item 14.

### 2026-12-25

- Open PRs #3924, #3923, #3922 touch none of these files; #3922 claims `sdk/src/sandbox`, so backlog item 2 waited. #3925 is this run.
- New item: api `user-files.service` and `skills.service` each held the revisioned-file rules (path, base64 and hash, 409 with the current revision, lost create and lost update). Skills `remove` had a third inline copy of the last. All now call `cloud/revisioned-files`. Truth table: same output for every input.
- Pinned first with one spec that runs the same cases against both services on Postgres, races included; green on the old code.
- Mutation-checked 40 ways: 39 fail a test, and every new case fails at least once. The survivor drops the early revision check, which the guarded write repeats. Restored by SHA-256.
- An explore pass added backlog items 1–7.

### 2026-12-28

- Open PRs #3949, #3948, #3944 touch none of these files. #3950 is this run.
- Backlog item 2: 4 live copies of SDK `insideOf` → `isPathInside`. Same expression, so the truth table matches for every input. A fifth copy and a second `nearestExisting` served only `resolveInside` in `prebuilt/paths`; it and `displayPath` had no callers, so they are deleted.
- Pinned first through each caller (root itself, child, sibling that shares the root's name prefix, symlink into it); green on the old code. Then a table spec.
- Mutation-checked 27 ways (8 on the old copies, 19 on the new code). The lexical write check survived at first; a link outside the root that points back in now covers it. Restored by SHA-256.
- Found the trailing-slash root bug (item 2) and item 22.

### 2026-12-29

- #3977 is older and holds the core README; its session was told this PR adds one bullet there. #3979 is this run.
- Backlog item 3: 8 copies of the asleep check (2 more than listed, in the api webhook and status refresh services) → core `sandboxStatusIsAsleep`. Truth table: same output for every status, `null` and `undefined`.
- Two checks had no effect and are gone: `sleepAgent37Instance` returns on every status but `running` anyway, and `instanceObservationOf` gated a time that `agent37StartFailureOf` ignores unless the instance is asleep.
- Pinned first at every site (`stopped` counted, `deleted` refused); green on the old code.
- Mutation-checked 67 ways (24 on the old copies, 43 on the new code). One survived on the old code: it is the gate with no effect. Restored by SHA-256.

### 2026-12-30

- Open PRs #3991, #3990 touch none of these files. #3992 is this run.
- Backlog item 3: the webhook and the status refresh each stored the status, then closed or reopened the run → pods `applySandboxStatus`. Truth table: same output for all 12 statuses, applied or refused.
- Pinned first with one spec that sends every status through both services on Postgres. The refresh had no test for reopening a run, for the run times or for a refused `running`. Green on the old code.
- Mutation-checked 26 ways (12 on the old copies, 14 on the new code); none survived and every new case fails at least once. Restored by SHA-256.
- Found the keep-warm race (item 24).

### 2026-12-31

- Open PRs #4003–#4008. #4003 claims client `transcript-model` and #4006 the client README; this PR (#4009) adds one README bullet and told that session.
- New item: web `transcript-notices` and mobile `notice-fields` each held the words and tones of 15 notice kinds → client `entryNoticeOf`. Truth table: same title, body, tone, `markdown` and `shellEnded` for every input.
- Pinned first with one table spec per surface (exact output, plus the kinds each surface words itself); green on the old code. Then a client table spec.
- Mutation-checked 39 ways; none survived and every new case fails at least once. Restored by SHA-256.
- An explore pass extended items 3 and 4 and added items 25–29.
- Web `service-log-refusal.spec` (2 cases) fails in a full local web run, also on clean main; it passes alone and in CI. Another spec file probably leaks state into it.

### 2027-01-01

- Open PRs #4040, #4043, #4046–#4049 touch none of these files. #4050 is this run.
- Backlog item 4: the personal, group and project access grant services, the relocation layers and `grant-of-one` were one job written three times → one `AccessGrantsService` over `access-grant-tables`. Truth table: same output for every input; only tables, owner column, id prefixes and the personal path rule differ, and they stay data.
- Pinned with two specs that run the same cases in each scope through the router on Postgres; the final specs pass on the old code too.
- Mutation-checked 74 ways on the new code. The first round left 10 survivors, 9 of them in moving a grant between scopes; new cases cover them. Now none survives and all 72 tests fail at least once. Restored by SHA-256.
- Found the same triple in agent `cloud-config-*` (new item 4).
