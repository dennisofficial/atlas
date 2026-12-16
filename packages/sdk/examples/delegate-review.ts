import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  EToolEffect,
  ETurnStatus,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  inMemoryStore,
  type EventStore,
  type ModelAnswer,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const changelog = `2.4.0
- Added: bulk import for contacts from a CSV file.
- Added: an audit log for every admin action.
- Changed: the export command writes one file per table.
- Fixed: retries stopped after the third attempt.
- Removed: the legacy /v1/tokens endpoint.`

const draft = [
  'Draft release notes for 2.4.0',
  '- Import your contacts in bulk from a CSV file.',
  '- Every admin action is now recorded in an audit log.',
  '- The export command is 10 times faster.',
  '- Search results now include archived documents.',
  '- The legacy /v1/tokens endpoint is still available.',
]

const claimSchema = z.object({ claim: z.string().min(1) }).strict()

const reportSchema = z.object({ verdict: z.string(), evidence: z.string(), thread: z.string() })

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

class VerifyClaimTool extends SchemaTool<typeof claimSchema> {
  readonly name = 'verify_claim'
  readonly description =
    'Check one factual claim from the draft release notes against the 2.4.0 changelog.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = claimSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly options: { store: EventStore; model: ModelAnswer }) {
    super()
  }

  protected override async run(args: ToolRun<typeof claimSchema>): Promise<ToolOutcome> {
    const childThread = `claim-${args.idempotencyKey}`
    const child = createAgent({
      ...this.options,
      threadId: childThread,
      systemPrompt: [
        'You check one claim from release notes against a changelog.',
        'The changelog in the task is your only evidence. You have no other source and no tools.',
        'Line 1: SUPPORTED, UNSUPPORTED or CONTRADICTED. Line 2: the changelog line you used, or none.',
      ].join('\n'),
    })

    const handleAbort = (): void => child.interrupt()
    args.signal.addEventListener('abort', handleAbort, { once: true })
    try {
      const task = [`Claim: ${args.input.claim}`, '', 'Changelog for 2.4.0:', changelog].join('\n')
      const outcome = await child.send(task)
      if (outcome.status !== ETurnStatus.Completed) {
        return { ok: false, reason: `verifier stopped: ${outcome.status}` }
      }
      const verdict = readVerdict(await child.lastText())
      if (verdict === undefined) {
        return { ok: false, reason: 'verifier gave no verdict' }
      }
      return {
        ok: true,
        output: { ...verdict, thread: childThread },
        modelText: `${verdict.verdict} (${verdict.evidence}) from thread ${childThread}`,
      }
    } finally {
      args.signal.removeEventListener('abort', handleAbort)
    }
  }
}

const main = async (): Promise<number> => {
  const provider = createOpenAICompatible({
    name: 'editor',
    baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
    apiKey: process.env.MODEL_API_KEY,
    includeUsage: true,
  })
  const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
  const store = inMemoryStore()

  const editor = createAgent({
    model,
    store,
    threadId: 'release-notes-2-4-0',
    systemPrompt: [
      'You are the technical editor of a developer product.',
      'Check each factual claim about 2.4.0 with verify_claim, one call per claim.',
      'Check features, versions, endpoints and numbers. Skip opinions.',
      'Keep supported claims. Correct contradictions using the evidence.',
      'Drop unsupported claims and explain why.',
      'List failed and missing checks separately as unverified.',
    ].join('\n'),
    tools: [new VerifyClaimTool({ store, model })],
    maxSteps: 8,
  })

  const reports: z.infer<typeof reportSchema>[] = []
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
      console.log('checked', report.data.verdict, report.data.thread, report.data.evidence)
      reports.push(report.data)
    }
  })

  const extraClaim = process.argv.slice(2).join(' ').trim()
  const claims = extraClaim === '' ? draft : [...draft, `- ${extraClaim}`]

  const result = await editor.send(claims.join('\n'))
  console.log('turn', result.status)
  if (result.status !== ETurnStatus.Completed) {
    console.error('editor stopped before it finished the review')
    return 1
  }
  console.log(result.text ?? '(no answer)')

  for (const report of reports) {
    const rows = await store.load(report.thread)
    console.log(report.thread, rows.length, 'stored events')
  }

  if (reports.length === 0) {
    console.error('the editor delegated no claim, so nothing was verified')
    return 1
  }
  console.log('verdicts', reports.map((report) => report.verdict).join(' '))
  return 0
}

process.exitCode = await main()
