# Test your agent

Test the behaviour you care about without a model key, a network call or a sandbox bill. This guide adds a scripted model to a test, then builds one eval that sends a message, checks what the agent did, and grades the reply.

## Test with a scripted model

A model call is the slow, paid, non-deterministic part of a test. Replace it with `scriptedModel` from `@byatlas/agent-sdk/testing`. It is a Vercel AI SDK `LanguageModelV4`, so it goes wherever a real model goes, and it replays the steps you write.

`ScriptedStep` accepts a string for a text step, or an object with `text`, `toolCalls`, `usage`, `streamMs` or `error`. A `ScriptedToolCall` names the tool (`name`), its `input` and an optional `id`. A `ScriptedUsage` sets the tokens the step reports, so spend assertions have a value. `streamMs` splits a text step into deltas over that many milliseconds, which is how a test sees the redactor hold back a partial token or `modelTimeoutMs` fire mid-reply. `error` fails the step instead of answering, so a test can check a failed turn. `ScriptedModelOptions` sets the `provider` and `modelId` the model reports; both default to `scripted`.

```ts
import { createAgent } from '@byatlas/agent-sdk'
import { scriptedModel } from '@byatlas/agent-sdk/testing'
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Read the weather for one city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city}: sunny`,
})

const agent = createAgent({
  model: scriptedModel([
    { toolCalls: [{ name: 'weather', input: { city: 'Brooklyn' } }] },
    { text: 'It is sunny in Brooklyn.', usage: { inputTokens: 120, outputTokens: 8 } },
  ]),
  tools: { weather },
  analytics: false,
})

const turn = await agent.send('What is the weather in Brooklyn?')
```

The script is consumed in call order, so a turn that calls a tool reads the second step after the tool result. When the script runs out, the model call fails, and the turn reports that failure. That is deliberate: a test that needs more steps than it scripts is a test that changed.

Set `analytics: false` in tests. The npm build sends product analytics by default, and a test should not add to them.

## Assert on the turn

A `TurnResult` already carries what most tests need: `status`, `text`, `output` and `spend`. Read `result.spend?.steps` and `result.spend?.costUsd` to bound a turn. Read the thread with `agent.history()` to see tool calls, approvals and denials.

For events that are not rows in the thread, use `collectAgentEvents`. It reads `agent.events()` into an `AgentEventCollector` while the agent runs; call `stop()` when you have what you need, or let the test end. `stop()` ends the subscription at once: the agent drops the reader, and `collector.events` stops growing. The agent keeps running.

```ts
import { collectAgentEvents } from '@byatlas/agent-sdk/testing'

const collector = collectAgentEvents(agent)
const turn = await agent.send('Say hello.')
collector.stop()

const kinds = collector.events.map((event) => event.type)
```

`collectAgentEvents` gives you the raw stream, including step events and `turn-end`. Use it to test a UI adapter, a transport or a plugin's event.

## Write an eval

An eval is a named test with two parts: the agent under test, and a `run(t)` function that sends messages and records assertions. Declare it with `defineEval`. The signature is `EvalDefinition`: `name`, `createAgent` options (or an `agent`), `model`, `judge`, `judgeThreshold`, `run` and `timeoutMs`.

```ts
import { defineEval, runEval, scriptedModel } from '@byatlas/agent-sdk/testing'

const weatherEval = defineEval({
  name: 'answers with the weather tool',
  model: () =>
    scriptedModel([
      { toolCalls: [{ name: 'weather', input: { city: 'Brooklyn' } }] },
      { text: 'It is sunny in Brooklyn.' },
    ]),
  createAgent: { tools: { weather }, analytics: false },
  run: async (t) => {
    await t.send('What is the weather in Brooklyn?')
    t.succeeded()
    t.calledTool('weather', { city: 'Brooklyn' })
    t.textContains('sunny')
    t.stepsUnder(4)
  },
})

const result = await runEval(weatherEval)
if (!result.passed) throw new Error(result.failures.map((failure) => failure.name).join(', '))
```

`EvalContext` is the `t` your `run` receives. It holds the `agent`, the `turns` it sent and the `history` as of the last send, and it records every assertion into `EvalAssertion` entries: a `name`, `ok` and, on a failure, a `detail`. A check never throws. That way one run reports every problem, not just the first.

The assertions cover what agents usually get wrong:

| Check                    | It records                                                     |
| ------------------------ | -------------------------------------------------------------- |
| `t.succeeded()`          | Every turn completed.                                          |
| `t.calledTool()`         | A `ToolCall` happened, and its input matches.                  |
| `t.didNotCallTool()`     | A tool never ran.                                              |
| `t.approvalsRequested()` | An `ApprovalRequest` was recorded, and the call input matches. |
| `t.textContains()`       | The last turn's text contains a value.                         |
| `t.textMatches()`        | The last turn's text matches a regular expression.             |
| `t.outputEquals()`       | The last turn's typed output equals a value.                   |
| `t.outputMatches()`      | The last turn's output parses with a schema.                   |
| `t.stepsUnder()`         | The last turn used at most a number of steps.                  |
| `t.costUnder()`          | The last turn cost at most a number of dollars.                |
| `t.judge()`              | A judge model's grade reaches the threshold.                   |
| `t.check()`              | Anything else, with your own name and detail.                  |

A `ToolMatcher` is either a predicate or a value. `matchesValue` compares an object as a deep subset, so `{ city: 'Brooklyn' }` matches an input that carries more fields. That keeps a test about one field from breaking when a tool schema grows.

## Run an eval inside a test

`runEval` returns an `EvalResult`: `name`, `passed`, every `assertions` entry, the `failures` and the `error` that stopped the run. It does not throw on a failed assertion, so a test can print the whole result.

A model or judge written as a function is called once per run, so one definition can run more than once. A model passed as a value is consumed by the first run.

`expectEval` is the one-line form. It runs the eval and throws `EvalFailure` when it does not pass. The message names the eval and every failed assertion, so a red test tells you what broke.

```ts
import { expectEval } from '@byatlas/agent-sdk/testing'
import { test } from 'bun:test'

test('answers with the weather tool', () => expectEval(weatherEval))
```

`runEval` and `expectEval` do not import `bun:test`, `vitest` or `node:test`. Use them from any runner, or from a script. `runEval` closes the agent when the run ends, which ends a sandbox session if one was opened.

Set `timeoutMs` on the definition when a hung eval would stall CI. The run fails with a message that names the timeout.

## Grade a reply with a judge

Some answers are right or wrong in ways a regular expression cannot see. `t.judge` sends the user's message and the agent's reply to a judge model with your criteria, and reads a JSON score back. The `JudgeModel` is a gateway model id or an AI SDK model. `JudgeOptions` sets `on` (the value to grade), `model`, `rubric`, `threshold` and `record`.

```ts
const evalWithJudge = defineEval({
  name: 'explains a refund clearly',
  model: scriptedModel(['The refund is on its way.']),
  createAgent: { analytics: false },
  judge: 'anthropic/claude-haiku-4.5',
  judgeThreshold: 0.7,
  run: async (t) => {
    await t.send('Where is my refund?')
    await t.judge('The answer says when the money arrives.', { threshold: 0.9 })
  },
})
```

The judge makes one model call and returns a `JudgeResult`: `score` from 0 to 1, `pass` against the threshold, and a `reason`. It reads the score from a JSON object with a `score` field, or from a reply that is only a number. It does not pick a number out of prose, so a judge that explains instead of scoring fails the eval with "did not answer with a score". A score outside 0 to 1 is refused the same way. `t.judge` records it as an assertion unless you pass `record: false`. `judgeAnswer` is the same call without an eval around it, when you want to grade a saved answer in a script.

To keep a judge test offline, pass `scriptedModel([...])` as the judge with a step that answers `{"score": 0.9, "reason": "..."}`. The judge under test is then a fixture like any other model.

## Check the result

Run the eval in your test runner. A passing eval prints nothing new; a failing one names the eval and each failed assertion. To see every assertion, call `runEval` and print `result.assertions`.

A scripted model has no catalogue price, so `t.costUnder` fails with `cost: undefined` unless the model bills through the gateway. Use `t.stepsUnder` for a scripted model, and `t.costUnder` with a real model in a spend eval.

## See a working example

[`examples/testing.ts`](../examples/testing.ts) runs an eval, prints each assertion, and collects an agent's events.
