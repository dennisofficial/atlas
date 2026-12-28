import { formatElapsed } from '../format-elapsed'
import { ECallState } from '../tool-runs'
import { CLAUSES, EGather } from '../tools/kinds'
import { MCP_TASK_RUNNING_NOTE } from '../tools/mcp'
import type { ReadImage } from '../tools/images'
import { plural } from '../tools/reading'
import {
  EAdvisorAction,
  EAgentAction,
  ECountUnit,
  EMeasureKind,
  EMemoryAction,
  EPathAction,
  ESessionAction,
  ESessionRecipient,
  EStatus,
  ETargetKind,
  type ToolMeasure,
  type ToolTarget,
} from '../view/target'
import type { ToolView } from '../view/types'

export type SentenceInput = Pick<ToolView, 'gather' | 'metric'>

export type ToolText = {
  line: string
  alone: string | undefined
  note: string
}

export const cloudTextOf = (view: ToolView): ToolText => ({
  line: cloudLineOf(view),
  alone: cloudTargetAloneOf(view.target),
  note: cloudNoteOf(view.measure),
})

export const cloudLineOf = (view: ToolView): string => {
  if (view.state === ECallState.AwaitingApproval) return cloudAwaitingLineOf(view.target)
  if (view.state === ECallState.Denied) return cloudRefusedLineOf(view.target, view.name)
  return cloudTargetLineOf(view.target)
}

const UNIT: Record<ECountUnit, [string, string]> = {
  [ECountUnit.Line]: ['l', 'l'],
  [ECountUnit.Match]: ['match', 'matches'],
  [ECountUnit.Path]: ['path', 'paths'],
  [ECountUnit.Task]: ['task', 'tasks'],
  [ECountUnit.Result]: ['result', 'results'],
  [ECountUnit.Byte]: ['B', 'B'],
  [ECountUnit.SubAgent]: ['sub-agent', 'sub-agents'],
  [ECountUnit.Blocked]: ['blocked', 'blocked'],
  [ECountUnit.Running]: ['running', 'running'],
  [ECountUnit.Ended]: ['ended', 'ended'],
}

const STATUS: Record<EStatus, string> = {
  [EStatus.Done]: 'done',
  [EStatus.Failed]: 'failed',
  [EStatus.Green]: 'green',
  [EStatus.New]: 'new',
  [EStatus.Edited]: 'edited',
  [EStatus.Killed]: 'killed',
  [EStatus.Pushed]: 'pushed',
  [EStatus.Committed]: 'committed',
  [EStatus.Staged]: 'staged',
  [EStatus.Denied]: 'denied',
  [EStatus.Awaiting]: 'approve?',
  [EStatus.Saved]: 'saved',
  [EStatus.Forgotten]: 'forgotten',
  [EStatus.Queued]: 'queued',
  [EStatus.Running]: 'running',
  [EStatus.Stopping]: 'stopping',
  [EStatus.AlreadyDone]: 'already done',
  [EStatus.AlreadyFailed]: 'already failed',
  [EStatus.AlreadyStopped]: 'already stopped',
  [EStatus.Blocked]: 'blocked',
  [EStatus.Paused]: 'paused with the move',
  [EStatus.WaitingForModel]: 'waiting for model access',
  [EStatus.AlreadyArchived]: 'already archived',
  [EStatus.Background]: 'background',
  [EStatus.Empty]: 'none',
  [EStatus.Quiet]: 'quiet',
  [EStatus.Read]: 'read',
  [EStatus.Cut]: 'cut',
  [EStatus.Stopped]: 'stopped',
}

const PATH_VERB: Record<EPathAction, string> = {
  [EPathAction.Read]: 'Read',
  [EPathAction.Generate]: 'Generated',
  [EPathAction.Write]: 'Wrote',
  [EPathAction.Create]: 'Created',
  [EPathAction.Edit]: 'Edited',
  [EPathAction.Editing]: 'Editing',
  [EPathAction.Writing]: 'Writing',
}

const MEMORY_VERB: Record<EMemoryAction, string> = {
  [EMemoryAction.Recall]: 'Recalled',
  [EMemoryAction.Remember]: 'Remembered',
  [EMemoryAction.Revise]: 'Revised',
  [EMemoryAction.Forget]: 'Forgot',
}

const AGENT_VERB: Record<EAgentAction, string> = {
  [EAgentAction.Spawn]: 'Spawned',
  [EAgentAction.Say]: 'Messaged',
  [EAgentAction.Resume]: 'Resumed',
  [EAgentAction.Stop]: 'Stopped',
}

const SESSION_VERB: Record<ESessionAction, string> = {
  [ESessionAction.Archive]: 'Archived',
  [ESessionAction.Message]: 'Messaged',
  [ESessionAction.Rename]: 'Renamed this session to',
  [ESessionAction.Spawn]: 'Started',
  [ESessionAction.Teammate]: 'Started teammate',
}

const quoted = (value: string): string => `“${value}”`

const inQuotes = (value: string): string => `"${value}"`

const SESSION_UNNAMED: Record<ESessionAction, string> = {
  [ESessionAction.Archive]: 'Archived an unnamed session',
  [ESessionAction.Message]: 'Messaged an unnamed agent or session',
  [ESessionAction.Rename]: 'Renamed this session',
  [ESessionAction.Spawn]: 'Started an unnamed session',
  [ESessionAction.Teammate]: 'Started an unnamed teammate',
}

const RECIPIENT: Record<ESessionRecipient, string> = {
  [ESessionRecipient.Parent]: 'the parent',
  [ESessionRecipient.Unnamed]: 'an unnamed agent or session',
}

const VERB_TARGET: Partial<Record<ETargetKind, string>> = {
  [ETargetKind.Query]: 'Searched the web for',
  [ETargetKind.Url]: 'Read',
  [ETargetKind.Pattern]: 'Searched for',
  [ETargetKind.Match]: 'Matched',
  [ETargetKind.Shell]: 'Checked',
}

export function cloudTargetLineOf(target: ToolTarget): string {
  switch (target.kind) {
    case ETargetKind.Path:
      return target.action === EPathAction.Read || target.action === EPathAction.Generate
        ? target.value
        : `${PATH_VERB[target.action]} ${target.value}`
    case ETargetKind.Plan:
      return 'Updated the plan'
    case ETargetKind.Mcp:
      return `${target.server} ${target.value}`
    case ETargetKind.Skill:
      return target.value === undefined ? 'Loaded a skill' : `Loaded the ${target.value} skill`
    case ETargetKind.Memory:
      return `${MEMORY_VERB[target.action]} ${target.value ?? 'a memory'}`
    case ETargetKind.Agent:
      return `${AGENT_VERB[target.action]} ${target.value ?? 'a sub-agent'}`
    case ETargetKind.Session:
      if (target.value !== undefined) {
        return `${SESSION_VERB[target.action]} ${inQuotes(target.value)}`
      }
      if (target.action === ESessionAction.Message && target.recipient !== undefined) {
        return `Messaged ${RECIPIENT[target.recipient]}`
      }
      return SESSION_UNNAMED[target.action]
    case ETargetKind.SubAgents:
      return 'Checked on the sub-agents'
    case ETargetKind.Browser:
      return target.value ?? 'Used the browser'
    case ETargetKind.Staged:
      return 'Staged the changes'
    case ETargetKind.Tests:
      return target.failed === null || target.failed === 0
        ? `Tests — ${count(target.passed)} pass`
        : `Tests — ${count(target.passed)} pass, ${count(target.failed)} fail`
    case ETargetKind.Typecheck:
      return target.ok ? 'Typecheck clean' : `Typecheck — ${plural(target.errors, 'error')}`
    case ETargetKind.Kill:
      return `Killed ${target.value ?? 'a shell'}`
    case ETargetKind.Advisor:
      return target.action === EAdvisorAction.Asking ? 'Asking the advisor' : 'Asked the advisor'
    case ETargetKind.Tool:
      return `Called ${target.value}`
    case ETargetKind.Push:
      return `Pushed to ${target.value ?? 'the remote'}`
    case ETargetKind.Commit:
      return `Committed ${quoted(target.value ?? 'a change')}`
    default:
      return target.value
  }
}

export function cloudTargetAloneOf(target: ToolTarget): string | undefined {
  if (target.kind === ETargetKind.Path) {
    if (target.action === EPathAction.Read) return `Read ${target.value}`
    if (target.action === EPathAction.Generate) return `Generated ${target.value}`
    return undefined
  }
  const verb = VERB_TARGET[target.kind]
  if (verb === undefined || !('value' in target)) return undefined
  return `${verb} ${target.value}`
}

export const cloudAwaitingLineOf = (target: ToolTarget): string =>
  `Waiting on you ${cloudTargetLineOf(target)}`

export const cloudRefusedLineOf = (target: ToolTarget, name: string): string => {
  const line = cloudTargetLineOf(target)
  return line === name ? `Refused ${name}` : `Refused ${name} ${line}`
}

export function cloudNoteOf(measure: ToolMeasure): string {
  switch (measure.kind) {
    case EMeasureKind.Count: {
      const unit = UNIT[measure.unit]
      return measure.unit === ECountUnit.Line
        ? `${count(measure.value)} ${unit[0]}`
        : plural(measure.value, unit[0], unit[1])
    }
    case EMeasureKind.Diff:
      return `+${measure.added} −${measure.removed}`
    case EMeasureKind.Exit:
      return `exit ${measure.value}`
    case EMeasureKind.Status:
      return STATUS[measure.value]
    case EMeasureKind.Label:
      return measure.value
    default:
      return ''
  }
}

export const cloudElapsedOf = (view: ToolView): string | null =>
  view.serverTask === true
    ? MCP_TASK_RUNNING_NOTE
    : view.elapsedMs === null
      ? null
      : formatElapsed(view.elapsedMs)

const TEXT_ONLY_REASON = 'the tool kept it text-only'

export const cloudImageReasonOf = (image: ReadImage): string =>
  image.notSentReason ?? TEXT_ONLY_REASON

const COUNT_FORMAT = new Intl.NumberFormat('en-US')

const count = (value: number): string => COUNT_FORMAT.format(value)

const CLAUSE_ORDER: readonly EGather[] = [
  EGather.Recall,
  EGather.Read,
  EGather.Search,
  EGather.List,
  EGather.Browse,
  EGather.Run,
  EGather.Watch,
]

export function cloudSentenceOf(views: readonly SentenceInput[]): string {
  const tally = new Map<EGather, number>()
  for (const view of views) {
    if (view.gather === null) continue
    tally.set(view.gather, (tally.get(view.gather) ?? 0) + 1)
  }

  const clauses = CLAUSE_ORDER.filter((gather) => tally.has(gather)).map((gather) => {
    const clause = CLAUSES[gather]
    const many = tally.get(gather) ?? 0
    return `${clause.verb} ${count(many)} ${many === 1 ? clause.noun[0] : clause.noun[1]}`
  })

  const sentence = clauses.join(', ')
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`
}

export function cloudMeasureOf(views: readonly SentenceInput[]): string {
  const totals = new Map<EGather, number>()

  for (const view of views) {
    if (view.gather === null || view.metric === null) continue
    if (CLAUSES[view.gather].unit === null) continue
    totals.set(view.gather, (totals.get(view.gather) ?? 0) + view.metric)
  }

  return CLAUSE_ORDER.filter((gather) => (totals.get(gather) ?? 0) > 0)
    .map((gather) => {
      const unit = CLAUSES[gather].unit
      const sum = totals.get(gather) ?? 0
      return unit === null ? '' : `, ${count(sum)} ${sum === 1 ? unit[0] : unit[1]}`
    })
    .join('')
}
