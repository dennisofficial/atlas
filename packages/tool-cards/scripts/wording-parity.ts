import realSlice from '../../client/src/transcript/__tests__/fixtures/real-slice.json' with {
  type: 'json',
}
import type { Event } from '@dltech/atlas-core'
import {
  cloudTextOf,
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

const webLabel = (call: ToolCall, cwd: string): string =>
  targetOf({ call, cwd }) ?? str(inputOf(call).url) ?? call.name

const webTitle = (call: ToolCall, view: ReturnType<typeof toolViewOf>): string => {
  const cwd = call.cwd ?? ''
  const label = webLabel(call, cwd)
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
const calls = toolRuns(events).flatMap((run) => run.calls)
let same = 0
const diffs: string[] = []
for (const call of calls) {
  const view = toolViewOf({ call, cwd: call.cwd ?? '' })
  const web = webTitle(call, view)
  const card = cloudCardFormatter.title(view)
  if (web === card) same += 1
  else
    diffs.push(
      `${view.kind}/${view.state} label=${JSON.stringify(webLabel(call, call.cwd ?? ''))} web=${JSON.stringify(web)} card=${JSON.stringify(card)}`,
    )
}
console.log(`${same}/${calls.length} title-equal`)
for (const diff of diffs.slice(0, 40)) console.log(diff)

const LIMIT = 4000
const clipped = (text: string): string | undefined =>
  text.length === 0 ? undefined : text.length <= LIMIT ? text : `…${text.slice(-LIMIT)}`
let outputSame = 0
const outputDiffs: string[] = []
for (const call of calls) {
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
console.log(`${outputSame}/${calls.length} output-equal`)
for (const diff of outputDiffs.slice(0, 40)) console.log(diff)
