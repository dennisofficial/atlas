import realSlice from '../../client/src/transcript/__tests__/fixtures/real-slice.json' with {
  type: 'json',
}
import { toCallId, type Event } from '@dltech/atlas-core'
import {
  cloudTextOf,
  ECallState,
  inputOf,
  str,
  targetOf,
  toolRuns,
  toolViewOf,
  type ToolCall,
} from '@dltech/atlas-tool-view'
import { EToolKind, TOOL_KINDS } from '@dltech/atlas-ui/ai/internal/kinds'

import { cloudCardFormatter } from '../src/cloud/formatter'
import { toolKindOf } from '../src/call-kind'

const TITLED = ['ok', 'failed', 'denied']

const webLabel = (args: { call: ToolCall; cwd: string }): string =>
  targetOf({ call: args.call, cwd: args.cwd }) ?? str(inputOf(args.call).url) ?? args.call.name

const webTitle = (args: { call: ToolCall; view: ReturnType<typeof toolViewOf> }): string => {
  const { call, view } = args
  const cwd = call.cwd ?? ''
  const label = webLabel({ call, cwd })
  const kind = toolKindOf(view)
  if (kind !== undefined) {
    const a = TOOL_KINDS[kind]
    if (view.state === 'pending') return `${a.running} ${label}`
    if (view.state === 'awaiting-approval') return `${a.ask} ${label}?`
    if (view.state === 'failed') return `${a.error} ${label}`
    if (view.state === 'denied') return `Denied ${label}`
    return `${a.done} ${label}`
  }
  if (TITLED.includes(view.state)) return cloudTextOf(view).line
  const a = TOOL_KINDS[EToolKind.Shell]
  if (view.state === 'pending') return `${a.running} ${label}`
  if (view.state === 'awaiting-approval') return `${a.ask} ${label}?`
  if (view.state === 'failed') return `${a.error} ${label}`
  if (view.state === 'denied') return `Denied ${label}`
  return `${a.done} ${label}`
}

const events = realSlice as unknown as Event[]
const stored = toolRuns(events).flatMap((run) => run.calls)

let ordinal = 0

const madeUp = (args: {
  name: string
  input: unknown
  output?: unknown
  state?: ECallState
  note?: string | null
}): ToolCall => {
  ordinal += 1
  const state = args.state ?? ECallState.Ok
  return {
    callId: toCallId(`wording-parity-${ordinal}`),
    name: args.name,
    input: args.input,
    output: args.output,
    modelText: '',
    cwd: '/atlas/workspaces/atlas',
    state,
    note: args.note ?? null,
    at: '2026-12-21T10:00:00.000Z',
    settledAt: '2026-12-21T10:00:01.000Z',
    attachments: [],
  }
}

const TALLY = ' 2 pass\n 0 fail\nRan 2 tests across 1 file. [42.00ms]'
const TS_ERROR = 'src/a.ts(1,1): error TS2322: Type is not assignable.'

const uncovered: readonly ToolCall[] = [
  madeUp({
    name: 'bash',
    input: { command: 'bun test packages/tool-view', description: 'Run the tool-view tests' },
    output: { exitCode: 0, stdout: TALLY },
  }),
  madeUp({
    name: 'bash',
    input: { command: 'bun test packages/tool-view', description: 'Run the tool-view tests' },
    output: { exitCode: 1, stdout: TALLY.replace('0 fail', '1 fail') },
    state: ECallState.Failed,
  }),
  madeUp({
    name: 'bash',
    input: { command: 'bunx tsc --noEmit', description: 'Typecheck apps/web' },
    output: { exitCode: 0, stdout: '' },
  }),
  madeUp({
    name: 'bash',
    input: { command: 'bunx tsc --noEmit', description: 'Typecheck apps/web' },
    output: { exitCode: 2, stdout: TS_ERROR },
    state: ECallState.Failed,
  }),
  madeUp({ name: 'bash', input: { command: 'git push origin main' }, output: { exitCode: 0 } }),
  madeUp({ name: 'bash', input: { command: "git commit -m 'fix: x'" }, output: { exitCode: 0 } }),
  madeUp({
    name: 'web_fetch',
    input: { url: 'https://ui.shadcn.com/docs' },
    output: { text: 'Components' },
  }),
  madeUp({
    name: 'grep',
    input: { pattern: 'ToolView', path: 'packages' },
    output: { matches: [] },
  }),
]

const calls = [...stored, ...uncovered]
let same = 0
const diffs: string[] = []
for (const call of calls) {
  const view = toolViewOf({ call, cwd: call.cwd ?? '' })
  const web = webTitle({ call, view })
  const card = cloudCardFormatter.title(view)
  if (web === card) same += 1
  else
    diffs.push(
      `${view.kind}/${view.state} label=${JSON.stringify(webLabel({ call, cwd: call.cwd ?? '' }))} web=${JSON.stringify(web)} card=${JSON.stringify(card)}`,
    )
}
console.log(
  `${same}/${calls.length} title-equal (${stored.length} stored, ${uncovered.length} synthetic)`,
)
if (diffs.length > 0) process.exitCode = 1
for (const diff of diffs.slice(0, 40)) console.log(diff)

const LIMIT = 4000
const clipped = (text: string): string | undefined =>
  text.length === 0 ? undefined : text.length <= LIMIT ? text : `…${text.slice(-LIMIT)}`
let outputSame = 0
const outputDiffs: string[] = []
for (const call of stored) {
  const view = toolViewOf({ call, cwd: call.cwd ?? '' })
  const web =
    view.state === 'ok'
      ? clipped(call.modelText)
      : view.state === 'failed'
        ? (call.note ?? 'The run failed.')
        : view.state === 'denied'
          ? clipped(call.note ?? '')
          : undefined
  const card = view.detail.lines.length === 0 ? undefined : view.detail.lines.join('\n')
  if (web === card) outputSame += 1
  else
    outputDiffs.push(
      `${view.kind}/${view.state} web=${JSON.stringify(web?.slice(0, 60))} card=${JSON.stringify(card?.slice(0, 60))}`,
    )
}
console.log(`${outputSame}/${stored.length} output-equal`)
for (const diff of outputDiffs.slice(0, 40)) console.log(diff)
