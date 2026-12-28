import { ECallState, settled, type ToolCallInput } from '../tool-runs'
import { callKindOf } from '../tools/call-kind'
import { classify } from '../tools/classify'
import { imageOf } from '../tools/images'
import { EDetail } from '../tools/kinds'
import { isOpenTaskCall } from '../tools/mcp'
import {
  commandLines,
  detailOf,
  diffOf,
  inputOf,
  outputOf,
  reasonOf,
  relativise,
  str,
  targetOf,
} from '../tools/reading'
import { ETone, type ToolApproval, type ToolDetail, type ToolView } from './types'

export function elapsedOf(call: ToolCallInput): number | null {
  const started = Date.parse(call.startedAt ?? call.at ?? '')
  const ended = Date.parse(call.settledAt ?? '')
  if (Number.isNaN(started) || Number.isNaN(ended)) return null
  return Math.max(0, ended - started)
}

export const toneOf = (call: ToolCallInput, failed: boolean): ETone => {
  if (call.state === ECallState.Denied) return ETone.Denied
  if (call.waiting === true) return ETone.Muted
  if (!settled(call)) return ETone.Running
  if (failed || call.state === ECallState.Failed) return ETone.Error
  return ETone.Ok
}

const pathFieldOf = (call: ToolCallInput): string | undefined =>
  str(inputOf(call).path) ?? str(inputOf(call).file_path) ?? str(inputOf(call).filePath)

const pathOf = (call: ToolCallInput, cwd: string): string | undefined => {
  const found = str(outputOf(call).path) ?? pathFieldOf(call)
  if (found === undefined) return undefined
  const path = relativise(found, cwd)
  return path.length === 0 ? undefined : path
}

const inputPathOf = (call: ToolCallInput, cwd: string): string | undefined => {
  const found = pathFieldOf(call)
  if (found === undefined) return undefined
  const path = relativise(found, cwd)
  return path.length === 0 ? undefined : path
}

const labelOf = (call: ToolCallInput, cwd: string): string =>
  targetOf({ call, cwd }) ?? str(inputOf(call).url) ?? call.name

function detailOfCall(args: { call: ToolCallInput; detail: EDetail; cwd: string }): ToolDetail {
  const { call, cwd } = args
  const lines = detailOf(call)
  const output = outputOf(call)

  switch (args.detail) {
    case EDetail.Diff: {
      const diff = diffOf(call)
      if (diff === null) return { kind: EDetail.Diff, lines }
      return {
        kind: EDetail.Diff,
        lines,
        path: diff.path,
        diff,
        added: diff.added,
        removed: diff.removed,
      }
    }
    case EDetail.File:
    case EDetail.Created:
      return { kind: args.detail, lines, path: pathOf(call, cwd) }
    case EDetail.Image:
      return {
        kind: EDetail.Image,
        lines,
        image: imageOf(call) ?? undefined,
        picture: call.image,
      }
    case EDetail.Reason:
      return { kind: EDetail.Reason, lines, reason: reasonOf(call) }
    case EDetail.Terminal:
      return {
        kind: EDetail.Terminal,
        lines,
        command: str(output.command) ?? str(inputOf(call).command) ?? commandLines(call).join('\n'),
        exitCode: typeof output.exitCode === 'number' ? output.exitCode : null,
        backgrounded: output.backgrounded === true,
        shellId: str(output.shellId),
      }
    case EDetail.Output:
      return {
        kind: EDetail.Output,
        lines,
        exitCode: typeof output.exitCode === 'number' ? output.exitCode : null,
      }
    default:
      return { kind: args.detail, lines }
  }
}

const approvalOf = (call: ToolCallInput): ToolApproval | undefined =>
  call.state === ECallState.AwaitingApproval
    ? {
        approvalId: call.approvalId ?? call.callId,
        callId: call.callId,
        ...(call.note === null ? {} : { reason: call.note }),
        input: call.input,
      }
    : undefined

export function toolViewOf(args: {
  call: ToolCallInput
  cwd?: string
  openTaskCallIds?: ReadonlySet<string> | undefined
}): ToolView {
  const { call } = args
  const cwd = (call.cwd ?? '') === '' ? (args.cwd ?? '') : (call.cwd ?? '')
  const reading = classify({ call, cwd })
  const elapsedMs = elapsedOf(call)
  const serverTask = isOpenTaskCall({
    callId: call.callId,
    openTaskCallIds: args.openTaskCallIds,
  })

  return {
    callId: call.callId,
    threadId: call.threadId,
    name: call.name,
    kind: callKindOf(call.name),
    class: reading.klass,
    gather: reading.gather,
    state: call.state,
    tone: toneOf(call, reading.failed),
    target: reading.target,
    label: labelOf(call, cwd),
    path: pathOf(call, cwd) ?? inputPathOf(call, cwd),
    measure: reading.measure,
    failed: reading.failed || call.state === ECallState.Failed,
    metric: reading.metric,
    detail: detailOfCall({ call, detail: reading.detail, cwd }),
    mcp: reading.mcp,
    approval: approvalOf(call),
    elapsedMs,
    live: !settled(call),
    ...(serverTask ? { serverTask: true as const } : {}),
    ...(call.waiting === true ? { waiting: true } : {}),
  }
}

export const toolViewsOf = (calls: readonly ToolCallInput[]): readonly ToolView[] =>
  calls.map((call) => toolViewOf({ call }))
