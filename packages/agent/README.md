# @dltech/atlas-agent

The loop that every agent runs: one turn, its steps, its tool calls, its retries and its ending.
A main agent, a sub-agent and a teammate all run this loop. It knows nothing of pods or leases.

## Owns

- The turn runner: `say`, `runTurn` and `resume`, and the outcome of each.
- The step loop: the model step, the chunk stream, the loop guard, the retry and the recovery.
- Tool dispatch and the tool registry.
- The hook chain: the order of hooks and the budget of each hook call.
- Intake: how a pending input becomes part of the next step.
- The trace of a turn: the root span, and one span for each collaborator that the loop calls.
- Turn spend, and the model failures that a turn records.

## Does not own

- The pod, the lease and the process: `@dltech/atlas-host`.
- Assembly rules, events and port contracts: `@dltech/atlas-core`.
- The tools themselves: `@dltech/atlas-plugin-sdk` plugins and the agent host.
- Persistence: a record adapter implements `AgentRecordPort`.

## Entry points

| Import                        | Use it for                                             |
| ----------------------------- | ------------------------------------------------------ |
| `@dltech/atlas-agent`         | The loop, the hook chain, dispatch, intake and errors. |
| `@dltech/atlas-agent/testing` | A scripted model, an in-memory record and fake tools.  |

## Capabilities

### Run a turn

- `LoopTurnRunner`: the runner. Construct it with `TurnDeps`.
- `TurnRunner`: the abstract port with `say`, `runTurn` and `resume`.
- `TurnDeps`: the record, the model, the ids, the assembly, the tools, the hooks and the tracer. The
  package exports the type so a caller that supplies overrides (the SDK) picks the fields by name.
- `TurnOutcome`, `ETurnStatus`: how a turn ends. Read `outcome.status`:
  - `Paused` carries the `callId` and `reason` of a pending tool call, for example a request for approval.
  - `Parked` carries the `callId` of a call whose result arrives later from outside the turn. The
    turn that settles it continues the work.
  - `Interrupted` reports the result of `committedSinceLastMessage` in `committed`.
  - `WaitingForModel` leaves the turn open. Check `waiting.cause` for a model availability or control plane issue. `waiting.resetAt` can be `null`.
  - `HandoffPaused` ends `relocation-paused`: a handoff continues the turn on another host. Do not
    retry it here.
  - `Failed` carries `message`, `cause` and an optional `failure`. Every status carries `runId`.
- `committedSinceLastMessage(events)` checks events after the last `user-said`. It returns `true` for `tool-called` or for `assistant-said` with a text part.
- `PauseSignal`: pause a running turn at the next step boundary. `say`, `runTurn` and `resume` take it
  as `pause`; a paused turn ends `relocation-paused`. `beginModelStep` refuses a new model step once
  paused, and `abortModelStep` cuts the stream and nothing else for a hand-off. `beginStepSettle`
  holds a step from its stream to the write that records it, and `whenStepSettled` reports when no
  such step is settling: that is the wait a drain takes, so the reply that streamed lands before the
  lease goes back and tool work never holds it.
  A tool call that throws `CallHandedOffError` from `@dltech/atlas-core` also ends the turn `relocation-paused`.
- `ModelContextPort.read({ threadId })`: the events for assembly. After a mid-turn rotation the optional `rotationPromptIds` set identifies the original operator messages in these events, not new inputs.
- `TurnDeps.uploads`: a `SaidUploadsPort` places on disk the files a said message or an agent report carries. The loop asks it only for the files the log holds no placement fact for. It appends one `upload-placement` fact for each file that the port answers, a missing one included, through `AgentRecordPort.appendFacts`.
  - The loop copies a file of the current message beside the model call when `expectedPlacements` names its path as ready. A tool call, and the record of a reply that calls no tool, wait for that copy.
  - The loop places every other file before the model call. The base class names no path, so a port that does not override `expectedPlacements` holds the model call for every file.
  - A turn that hands off or stops cancels the copy. The next turn places the file again before a pending tool call runs.
- `TurnDeps.endsTurn`, `TurnEndingCall`: a settled call that says the turn ends, such as one that carries the final answer, stops the loop before the next model step. A result from an earlier turn does not end a later turn.
- `TurnDeps.retry`, `RetryDeps`: the retry policy of a step, its sleep, its jitter, its clock-jump detector and its log. `TurnDeps.waitState`, `ModelWaitObserver`: the port that the loop tells when a model call waits and when the model admits the step.

### Trace a turn

- `tracedTurnDeps(deps)`: wraps the record, the retry, the intake and the loop watch of a
  `TurnDeps`, so each call is a span, and feeds its own `firstToken` clock from the model's first
  chunk. The model's `model.call` span comes from the model port itself (`TracedModel`). It returns
  the deps unchanged when `deps.trace` is absent.
- `TracedModel({ inner, trace })`: a `ModelPort` that records each step as one `model.call` span
  with the `purpose` and `threadId` of the step's `call` tag, the request sizes and hashes, the
  first-chunk marks and the token usage, including usage the port reported before it failed. The
  agent host wraps every session model in it.
- `TracedClassifier({ inner, trace, status })`: a `ClassifierPort` that records each classify call
  as one `model.call` span while `status.on` is true. The API wraps the session classifier in it.
- The turn loop tags each step `{ purpose: EModelPurpose.Turn, threadId }`.
- `traceTurn({ trace, model, record, threadId, entry, queuedAt?, firstToken?, run })`: runs one turn as the
  root `turn` span. `entry` is `ETurnEntry.Start` or `ETurnEntry.Resume`. `queuedAt` is the ISO time that
  starts the `queuedMs` wait on the span, when the log holds no prompt time.
- `TurnDeps.trace`, `TurnDeps.firstToken`: the tracer, and the clock that stamps `firstTokenMs` on
  the turn span.

### Order the hooks

- `new HookChain({...})`: run the hooks of one phase in order. Each hook has a budget of 5000 ms unless `budgetMs` sets another. When a hook overruns, throws or returns `undefined`, the chain continues without its result and calls `onMishap`.
- `RegisteredHook`: one hook, with a `name`, an `order` and its `run`. Set `awaited: true` to wait for the hook without a timeout. `AfterToolHook` is the registered form of an `afterTool` hook.
- `HookChainArgs`: core's `HookRegistrations` plus the per-call `budgetMs`, `onMishap` handler and `trace` port. `EHookPhase` identifies the phase in a trace. `Bounds` includes the budget and the mishap handler.
- `RegisteredBeforeTurn`: a registered `beforeTurn` hook with an optional `prepare(args)` that returns
  the function to run in its stage. `HookChain.beforeTurn` calls every `prepare` first, so reads that
  do not depend on an earlier stage start together with it. Stages, budgets and draft order stay as
  they are; a `prepare` that throws leaves the hook on its plain `run`.
- `HookChain.beforeStep({assembled, trace, signal})`: `signal` is the abort signal of the turn the step
  belongs to. It is the same object on every step of one turn and a new one on the next turn, so a
  hook can start work on one step, collect it on a later step of that turn, and drop it when the
  signal changes or aborts. A hook keeps such work in its own closure: it lives as long as the held
  session and is lost on a handoff.

### Dispatch a tool call

- `ToolRegistry`, `InMemoryToolRegistry`: find a tool by name and declare it to the model.
- `ToolDispatcher`: the abstract dispatcher. `HookedToolDispatcher` runs the hook phases around
  each call. Its `sandbox` argument hands each call a core `ToolSandboxPort`.
- `TurnDeps.dispatch`: the dispatcher that runs the tool calls of the turn. Without it, the turn stops at the first
  tool call with `ETurnStatus.Paused` and the call id.
- `DispatchArgs`, `DispatchableCall`: what a dispatcher receives for one call.
- `DispatchArgs.threadRequest`, core's `ThreadRequestPort`: a dispatcher hands each tool a port that
  reassembles this thread's own request for the provider identity the tool names, from the same
  rules and annotators the main step uses, and without `beforeStep` so a once-only hook never runs
  for it. Its optional `beforeAnnotators` shapes the messages the tool will not send before the
  annotators place cache breakpoints, so the breakpoints land on the tail that survives.
- `withDiscoveryTools(registry)`, `ToolSearchTool`: add `tool_search`, which finds a tool declared `deferred` and makes it callable on the next step. `deferredListingHook({ declarations })` is the `beforeTurn` hook that pins the list of deferred tool names.
- `TurnDeps.onceLedger`: an `OnceLedger` runs one keyed decision once, so a retry does not repeat it.
  The answer of each `beforeTool` hook is such a decision; its key starts with `HOOK_FACT_KIND`.
- A used-up credential is not retried as it is: the step asks `ModelPort.failover` for another account of the same provider and kind and runs the step again, once per account.

### Take in an input

- `AgentIntake`: `prepare({threadId})` returns the pending drain, and an optional `subscribe`.
- `PendingDrain`: the drafts, the wake flag and the optional `acknowledge` and `release` of a drain.
- `TurnDeps.contextRelief`, `ContextRelief`: the before-step relief. Before each model step the loop calls `decide({events, projected, window})` (sync; `projected` may be `null`) and gets a core `ReliefChoice`. On anything but `Hold` it calls `relieve({threadId, choice, projected, window, sizes, signal, countSpend})`, which answers `EReliefOutcome.Rotated`, `Nudged` or `Held`. `countSpend` reports the tokens and the charge of the relief's own model call. After `Rotated` or `Nudged` the loop re-assembles the step from the record; after `Held` it runs the step as assembled. The optional `beforeStep({events, projected, window, wait, signal})` runs after the step is assembled, on the projection the rotation decision uses, so work it appends (an automatic summary) is seen by the request about to be sent; `wait` is false when this step already waited once. It answers whether a wait let that work land, and the loop then reopens the step (`opened.kind === 'reopened'`) to assemble it again from the fresh events.

### Record the spend and the failure

- `TurnLedgerPort`, `TurnSpend`, `ThreadTreeSpend`: record what a turn cost, and what a thread and the agents it delegated to cost in all. `TurnSpend.billedUsd` is the charge that the provider reported, kept only when every step that reported usage also reported a charge.
- `TurnDeps.preferBilledUsd`: state the charge that the provider reported for a step in the step reading, in place of the catalogue price.
- `ModelStreamError`, `StreamStallError`, `MessageConversionError`, `ModelAdmissionBlockedError`:
  the failures a provider raises.
- `TurnFault`, `causeChainOf(error)`, `runFailureWith({...})`: name the failure for the record.
- `NormalizeFailure`: how a provider error becomes a `RunFailure`. `TurnDeps` requires one.
- `safeFailureMessage(message)`, `blockedFailureOf(chain)`: remove secrets from a provider message,
  and find an admission block in a cause chain.
- `OPERATOR_STOP_REASON`: the abort reason that marks a turn stopped by the operator.
- `guardRepeatLoop({...})`, `MAX_LOOP_CUTS_PER_TURN`: stop a loop that repeats itself.
- `TurnDeps.watchLoop`: a `LoopWatch` that judges the events before each model step.
  `jevLoopWatch({ decisions, enabled })` builds one from a `DecisionPort`, and it answers `Clear`
  while `enabled()` is false. Cut a loop only on an `ELoopWatch.Looping` verdict that names
  `loopStartSeq`. Other verdicts let the step proceed.

### Settle and report

- `settleCrashedCalls({record, ids, threadId, settleOf})`, `CrashedCallSettle`, `ECrashedCall`: a call
  a restart left open is held (`Hold`) so the loop settles it again from durable steps and the daemon's
  answer, or has an interrupted result recorded (`Interrupt`) on a proven pod restart.
  `ToolEffectResolver` stays the runtime's per-tool effect.
- `crashSettlePolicyOf({call, effectOf, ownedByDaemon?, ownedByRecordedStep?})`: the decision both a
  pod host and the SDK take for one crashed call. A call the daemon owns or a step claims is held; so
  is a read; anything else, a write or a tool it cannot name, is interrupted. Each surface passes its
  own ownership callbacks, and an embedder with neither leaves them out.
- `enterThread({runner, resume, threadId, signal?, pause?, queuedAt?})`: the one place a surface picks
  `resume` or `runTurn` for a thread, so a pod host and the SDK enter the same way.
- `PendingDrain.consumedInboxIds` passes the inbox IDs to `AgentRecordPort.append` when the adapter commits delivery and log rows in one transaction. An adapter that stores consumption markers in the log omits it.
- `AgentOutput`, `AgentOutputEvent`, `StepStreamEvent`, `StepKey`: report each step, chunk and tool
  output to a surface.

### Test the loop

- `new ScriptedModel(script, identity?, fileExists?, contextWindow?)`, `ScriptedModelStep`: a model
  that answers with a fixed script. The optional positional arguments set the provider identity, a
  `fileExists` callback and the context window its `traits()` report. A step may carry `usage`,
  which lands on the step result.
- `InMemoryAgentRecord`, `InMemoryModelContext`, `InMemoryIntake`, `InMemoryOnceLedger`: the
  in-memory ports a spec runs the loop against.
- `FakeTool`, `fakeToolRegistry(tools)`, `SequentialIds`: a tool and ids for a spec.

## Usage

```ts
import { defaultPipeline } from '@dltech/atlas-core'
import { LoopTurnRunner } from '@dltech/atlas-agent'

const runner = new LoopTurnRunner({
  record, // an AgentRecordPort
  modelContext: record, // a ModelContextPort
  model, // a ModelPort
  ids, // an IdPort
  assembly: defaultPipeline({ prompt, launchDirectory }),
  hooks: pod.hooks, // a HookChain, or leave it out
  launchDirectory,
  normalizeFailure, // how a provider error becomes a RunFailure
})

const outcome = await runner.say({ threadId, text: 'What changed?' })
```

## Rules

- Provide `record`, `modelContext`, `model`, `ids`, `assembly`, `launchDirectory` and
  `normalizeFailure`. `TurnDeps` requires them.
- Do not read the filesystem or the network here. Add a port to `TurnDeps` instead.
- Do not write to the log directly. Every draft goes through `AgentRecordPort`.
- An adapter for `AgentRecordPort` overrides `factsOfKind({threadId, kind})` and
  `appendFacts({threadId, runId, facts})`. The base class answers no facts and keeps none.

## See also

- [docs/decisions/0021-v2-loop-runs-on-the-agent-host.md](../../docs/decisions/0021-v2-loop-runs-on-the-agent-host.md).
- [docs/architecture.md](../../docs/architecture.md) for the port and adapter rules.
