import type { ReferenceGroupProse } from './reference-prose-types'

export const testingGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Testing',
    intro:
      'Test an agent without a model key or a provider call from `@byatlas/agent-sdk/testing`. A scripted model replays fixed steps, `defineEval` sends messages and records assertions, and `runEval` reports every failure. It needs `ai@7`, an optional peer the SDK already asks for.',
    entries: [
      {
        name: 'scriptedModel',
        summary:
          'Build a `LanguageModelV4` that replays fixed steps. Pass it as `model`; every model call consumes the next step.',
        members: {
          steps:
            'The steps in call order. A string is one text step; an object names its text, tool calls, usage or error.',
          options: 'The provider and model id the model reports. Both default to `scripted`.',
        },
        exampleFile: 'testing',
      },
      {
        name: 'ScriptedStep',
        summary: 'One model answer: a text step, or an object step.',
        members: {
          text: 'The text the model says.',
          toolCalls: 'The tools the model calls, in order.',
          usage: 'The tokens the step reports to the spend ledger.',
          streamMs: 'Split the text into deltas over this many milliseconds.',
          error: 'Fail the step with this error instead of answering.',
        },
      },
      {
        name: 'ScriptedToolCall',
        summary: 'One tool call a step scripts.',
        members: {
          name: 'The tool to call.',
          input: 'The input the tool receives. Defaults to `{}`.',
          id: 'The call id the record uses. Defaults to a generated id.',
        },
      },
      {
        name: 'ScriptedUsage',
        summary: 'The tokens a step reports, so a test can assert on spend.',
        members: {
          inputTokens: 'The prompt tokens.',
          outputTokens: 'The completion tokens.',
          cacheReadTokens: 'The prompt tokens served from the cache.',
          cacheWriteTokens: 'The prompt tokens written to the cache.',
        },
      },
      {
        name: 'ScriptedModelOptions',
        summary: 'What the scripted model reports about itself.',
        members: {
          provider: 'The provider id. Defaults to `scripted`.',
          modelId: 'The model id. Defaults to `scripted`.',
        },
      },
      {
        name: 'defineEval',
        summary:
          'Declare one eval: an agent or the options to build one, the model, and a `run(t)` function that sends messages and records assertions. It throws on a definition that cannot run.',
        members: {
          definition: 'The eval. See `EvalDefinition`.',
        },
      },
      {
        name: 'EvalDefinition',
        summary:
          'One eval. `run` is the only function; the rest configure the agent and the judge.',
        members: {
          name: 'The name the runner reports, and the title a test uses.',
          description: 'One line that says what the eval checks.',
          model:
            'The model for the built agent, or a factory that builds a fresh one for each run.',
          judge:
            'The judge model `t.judge` uses, or a factory that builds a fresh one for each run. It takes a gateway id or an AI SDK model.',
          judgeThreshold: 'The score `t.judge` must reach when a call sets no threshold.',
          agent: 'An agent to run, or a factory that builds one for this run.',
          createAgent:
            'The `createAgent` options. The model comes from `model` when it leaves it out.',
          run: 'Send messages and record assertions. It receives the eval context `t`.',
          timeoutMs: 'Fail the eval after this many milliseconds.',
        },
      },
      {
        name: 'JudgeModelSource',
        summary:
          'A judge model, or a factory that builds a fresh one for each eval run, so one definition can run more than once.',
      },
      {
        name: 'runEval',
        summary:
          'Run one eval inside a test and return its result. A failed assertion does not throw; it is reported in `failures`.',
        members: {
          definition: 'The eval to run.',
        },
      },
      {
        name: 'expectEval',
        summary:
          'Run one eval and throw `EvalFailure` when it does not pass, so a test fails with every message in one error.',
        members: {
          definition: 'The eval to run.',
        },
      },
      {
        name: 'EvalResult',
        summary: 'What one run produced.',
        members: {
          name: 'The eval name.',
          passed: 'True when nothing threw and every assertion passed.',
          assertions: 'Every assertion, in the order it was recorded.',
          failures: 'The assertions that failed.',
          error: 'What stopped the run, when something threw.',
        },
      },
      {
        name: 'EvalFailure',
        summary: 'Thrown by `expectEval`. Its message names the eval and every failed assertion.',
        members: {
          result: 'The result that failed, so a caller can inspect it.',
        },
      },
      {
        name: 'EvalAssertion',
        summary: 'One recorded check.',
        members: {
          name: 'What the check looked at.',
          ok: 'Whether the check passed.',
          detail: 'What the check found, when it failed.',
        },
      },
      {
        name: 'EvalContext',
        summary:
          'The `t` an eval receives: it sends messages, reads the history and records assertions. A failed assertion is recorded, not thrown, so one run reports all of them.',
        members: {
          agent: 'The agent under test.',
          turns: 'Every turn sent so far, in order.',
          history: 'The thread record as of the last send.',
          send: 'Send a message and return the turn.',
          check: 'Record a check with a name, a condition and an optional detail for a failure.',
          succeeded: 'Check that every turn completed.',
          calledTool: 'Check that a tool was called, and that its input matches a matcher.',
          didNotCallTool: 'Check that a tool was never called.',
          approvalsRequested: 'Check that an approval was requested, and match the call input.',
          textContains: "Check that the last turn's text contains a value.",
          textMatches: "Check that the last turn's text matches a regular expression.",
          outputEquals: "Check that the last turn's typed output equals a value.",
          outputMatches: "Parse the last turn's typed output with a schema.",
          stepsUnder: 'Check that the last turn used at most a number of model steps.',
          costUnder: 'Check that the last turn cost at most a number of dollars.',
          judge: 'Grade the last turn with a judge model and record the grade.',
        },
      },
      {
        name: 'ApprovalRequest',
        summary: 'The recorded event for one approval the agent asked for.',
        members: {
          callId: 'The tool call that waits for the answer.',
          reason: 'Why the agent asked.',
        },
      },
      {
        name: 'ToolCall',
        summary: 'The recorded event for one tool call, including its input.',
        members: {
          callId: 'The id the call and its result share.',
          name: 'The tool that was called.',
          input: 'The input the call carried.',
        },
      },
      {
        name: 'ToolMatcher',
        summary:
          'A tool input matcher: a predicate over the input, or a value compared as a deep subset, or an exact value.',
        members: {
          input: 'The input the predicate receives.',
        },
      },
      {
        name: 'matchesValue',
        summary:
          'Compare an actual value with an expected one. An object matches when every one of its keys matches, so a matcher names only the fields it cares about.',
        members: {
          expected:
            'The function, object, array or value to match. A function runs as a predicate.',
          actual: 'The value the agent produced.',
        },
      },
      {
        name: 'JudgeOptions',
        summary: 'How one `t.judge` call grades.',
        members: {
          on: "The value to grade. Defaults to the last turn's text.",
          model: 'The judge model. Defaults to the model `defineEval` names.',
          rubric: 'Extra grading instructions.',
          threshold:
            "The score the grade must reach. Defaults to the eval's `judgeThreshold`, or `0.5`.",
          record: 'Record the grade as an assertion. Defaults to `true`.',
        },
      },
      {
        name: 'judgeAnswer',
        summary:
          'Ask a judge model to grade one answer against criteria. It makes one model call and reads a JSON score from the reply.',
        members: {
          request:
            'The model, the criteria, the request, the answer, the rubric and the threshold.',
          model: 'The judge: a gateway id or an AI SDK model.',
          criteria: 'What the grade measures.',
          input: 'What the user asked for.',
          output: 'The answer to grade.',
          rubric: 'Extra grading instructions.',
          threshold: 'The score the grade must reach. Defaults to `0.5`.',
        },
      },
      {
        name: 'JudgeResult',
        summary: 'One judge grade.',
        members: {
          score: "The model's grade, from 0 to 1.",
          pass: 'Whether the score reached the threshold.',
          reason: "The model's one-sentence reason for the score.",
        },
      },
      {
        name: 'JudgeModel',
        summary: 'A judge: a gateway model id, or an AI SDK `LanguageModelV4`.',
      },
      {
        name: 'collectAgentEvents',
        summary:
          "Read an agent's live event stream into a list, so a test can assert on the events a turn emitted.",
        members: {
          agent: 'The agent to read.',
        },
      },
      {
        name: 'AgentEventCollector',
        summary: 'The events collected so far, and the way to stop reading.',
        members: {
          events: 'Every event read so far, in arrival order.',
          stop: 'Stop reading. The agent keeps running.',
        },
      },
      {
        name: 'eventStoreContract',
        summary:
          'The conformance cases every `RemoteEventStore` must pass. Register them with your test runner to prove your own adapter.',
        members: { makeStore: 'A function that returns a fresh store for each case.' },
      },
      {
        name: 'EventStoreCase',
        summary: 'One named conformance case and the function that asserts it.',
        members: { name: 'The case name.', run: 'Run the case and throw on a failure.' },
      },
    ],
  },
]
