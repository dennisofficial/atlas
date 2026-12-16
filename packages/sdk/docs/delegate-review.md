# Cookbook: delegate a review to a child agent

The draft release notes say exports are “10 times faster”. The changelog says exports now write one file per table. How can you catch the unsupported speed claim before you publish?

Build an editor that can ask for a second opinion. It calls `verify_claim` with one claim at a time. Each call runs a child agent with the changelog and returns a verdict.

This is model-driven delegation from [Sub-agents](./sub-agents.md): the model chooses when to delegate. The [CI investigator](./ci-investigator.md) is the other pattern, where your code always runs the analyst first.

You need Bun and an OpenAI-compatible chat model that supports tool calling. The changelog and draft are included below.

## 1. Start the editor's thread

In an empty directory, install the dependencies. Create `review.ts` and add each TypeScript block below to that file, in order.

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
```

The provider talks to any OpenAI-compatible server, so point `MODEL_BASE_URL` at one that ends in `/v1`. `MODEL_ID` picks the model and `MODEL_API_KEY` is optional for a local server. The parent and the child share one store, so both threads land in the same place.

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  EToolEffect,
  ETurnStatus,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  inMemoryStore,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const store = inMemoryStore()
const threadId = 'release-notes-2-4-0'

const provider = createOpenAICompatible({
  name: 'editor',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})
const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
```

Swap `inMemoryStore()` for `fileStore('./threads')` when you want to keep the review after the process exits.

## 2. Keep the evidence in the tool

Keep the changelog in your application. The editor supplies only the claim. Your tool gives the child the same evidence for each check, without passing along the rest of the editor’s conversation.

```ts
const changelog = `2.4.0
- Added: bulk import for contacts from a CSV file.
- Added: an audit log for every admin action.
- Changed: the export command writes one file per table.
- Fixed: retries stopped after the third attempt.
- Removed: the legacy /v1/tokens endpoint.`

const claimSchema = z.object({ claim: z.string().min(1) }).strict()
```

Ask for a verdict on the first line and evidence on the second. If the first line isn’t a known verdict, report a failed check to the editor.

```ts
type Verdict = 'SUPPORTED' | 'UNSUPPORTED' | 'CONTRADICTED'

const readVerdict = (
  text: string | undefined,
): { verdict: Verdict; evidence: string } | undefined => {
  if (text === undefined) return undefined
  const [first, ...rest] = text.trim().split('\n')
  const verdict = first?.trim()
  if (verdict !== 'SUPPORTED' && verdict !== 'UNSUPPORTED' && verdict !== 'CONTRADICTED') {
    return undefined
  }
  return { verdict, evidence: rest.join(' ').trim() || 'none' }
}
```

Three verdicts, not two. `UNSUPPORTED` means the changelog never mentions it, so the editor drops the claim. `CONTRADICTED` means the changelog says the opposite, so the editor rewrites the claim from the changelog line.

## 3. Delegate from the tool

The tool creates a child per call, gives it its own thread, sends one task and reads the last message back. Building the thread id from `idempotencyKey` keeps two claims from reading each other's transcript, and a repeated call continues the same one.

```ts
async function verify(args: ToolRun<typeof claimSchema>) {
  // A verifier gets the claim and evidence, not the editor’s conversation.
  const child = createAgent({
    model,
    store,
    threadId: `claim-${args.idempotencyKey}`,
    systemPrompt: [
      'Check one claim. Use only the changelog as evidence.',
      'Line 1: SUPPORTED, UNSUPPORTED or CONTRADICTED.',
      'Line 2: the relevant changelog line, or none.',
    ].join('\n'),
  })

  const task = [`Claim: ${args.input.claim}`, 'Changelog for 2.4.0:', changelog].join('\n\n')

  const handleAbort = () => child.interrupt()
  args.signal.addEventListener('abort', handleAbort, { once: true })

  try {
    const result = await child.send(task)
    if (result.status !== ETurnStatus.Completed) {
      throw new Error(`Verifier stopped: ${result.status}`)
    }
    return readVerdict(result.text)
  } finally {
    args.signal.removeEventListener('abort', handleAbort)
  }
}
```

Now expose that function as a read-only tool. `output` gives your application a record of the check. `modelText` gives the editor the verdict and the reason for it.

```ts
class VerifyClaimTool extends SchemaTool<typeof claimSchema> {
  readonly name = 'verify_claim'
  readonly description =
    'Check one factual claim from the draft release notes against the 2.4.0 changelog.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = claimSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof claimSchema>): Promise<ToolOutcome> {
    const verdict = await verify(args)
    if (!verdict) return { ok: false, reason: 'Verifier gave no verdict' }

    return {
      ok: true,
      output: { ...verdict, thread: `claim-${args.idempotencyKey}` },
      modelText: `${verdict.verdict}: ${verdict.evidence}`,
    }
  }
}
```

The effect is `Read` because a check writes nothing outside the store, and recovery may repeat a read.

## 4. Decide when to delegate

Your code never counts claims. The editor decides how many checks the draft needs, so the tool description says "one factual claim". The system prompt says what counts as a claim and what to do with each verdict.

```ts
const editor = createAgent({
  model,
  store,
  threadId,
  systemPrompt: [
    'You are the technical editor of a developer product.',
    'Check each factual claim about 2.4.0 with verify_claim, one call per claim.',
    'Check features, versions, endpoints and numbers. Skip opinions.',
    'Keep supported claims. Correct contradictions using the evidence.',
    'Drop unsupported claims and explain why.',
    'List failed and missing checks separately as unverified.',
  ].join('\n'),
  tools: [new VerifyClaimTool()],
  maxSteps: 8,
})
```

`maxSteps` limits the editor to eight model steps. Each child runs its own turn, so the editor’s limit does not cap the total number of model requests.

## 5. Watch the delegation, then run the review

A verdict in the editor's answer is not evidence that a child produced it. The parent records a `tool-called` and a `tool-result` event per call, and each result names the child thread. That pair is the proof of the delegation.

```ts
const reportSchema = z.object({ verdict: z.string(), evidence: z.string(), thread: z.string() })
const checkedThreads: string[] = []

editor.on('event', (event) => {
  if (event.type !== 'event') return
  if (event.event.type === 'tool-called' && event.event.name === 'verify_claim') {
    console.log('checking', JSON.stringify(event.event.input))
  }
  if (event.event.type === 'tool-result' && event.event.name === 'verify_claim') {
    const report = reportSchema.safeParse(event.event.output)
    if (!report.success) {
      console.log('check failed')
      return
    }
    console.log('checked', report.data.verdict, report.data.thread)
    // Keep the thread ID so we can inspect the actual review.
    checkedThreads.push(report.data.thread)
  }
})
```

Now send the draft, then read each child thread from the shared store to confirm the child wrote a transcript of its own.

```ts
const draft = `Draft release notes for 2.4.0
- Import your contacts in bulk from a CSV file.
- Every admin action is now recorded in an audit log.
- The export command is 10 times faster.
- Search results now include archived documents.
- The legacy /v1/tokens endpoint is still available.`

const result = await editor.send(draft)
console.log('turn', result.status)
console.log(result.text)

for (const childThread of checkedThreads) {
  const rows = await store.load(childThread)
  console.log(childThread, rows.length, 'stored events')
}
```

Run it with your server's URL and model:

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun review.ts
```

If the editor checks each line once, you’ll see five `checking` lines and five `checked` lines. Compare the verdicts with this answer key:
- bulk import from CSV: `SUPPORTED`.
- audit log for admin actions: `SUPPORTED`.
- export is 10 times faster: `UNSUPPORTED`. The changelog changes the export and never mentions speed.
- search includes archived documents: `UNSUPPORTED`. No line matches.
- legacy `/v1/tokens` endpoint still available: `CONTRADICTED`. The changelog removes it.

The model may skip or repeat a claim. Compare the `checking` lines with the draft. A `check failed` line means the tool didn’t return a usable verdict. Treat any missing or failed checks as unresolved, even if the editor says the draft is ready.

Try adding `Bulk import handles 50,000 rows per file.` The changelog confirms bulk import but gives no row limit. The verdict should be `UNSUPPORTED`.

If you need a verdict for every line, split the draft yourself and run a verifier for each line. Use model-driven delegation when the editor should choose what to check.

## See a working example

[Run the release-notes reviewer](../examples/delegate-review.ts). It prints one line per verdict and a tally, takes an extra claim on the command line, and exits with status 1 when the editor delegates nothing — the wiring failure that a green-looking answer hides.

```sh
cp node_modules/@byatlas/agent-sdk/examples/delegate-review.ts .
bun delegate-review.ts "Search now understands typos."
```
