/**
 * The registry: every tool call, read once, before anything groups it.
 *
 * Grouping, phrasing, the right-hand measure and the expanded renderer all read from ONE
 * classification, so a tool that wants a different treatment is a single entry here rather than an
 * edit in four files that will disagree the first time somebody touches one.
 */

import { mcpServerTitleOf } from '@dltech/atlas-core'

import {
  cloudRefusedLineOf,
  cloudTargetAloneOf,
  cloudTargetLineOf,
  cloudNoteOf,
} from '../format/cloud'
import { ECallState, type ToolCall } from '../tool-runs'
import {
  EAdvisorAction,
  ECountUnit,
  EMeasureKind,
  EPathAction,
  EStatus,
  ETargetKind,
  NO_MEASURE,
  countOf,
  pathTarget,
  statusOf,
  textTarget,
  type ToolTarget,
} from '../view/target'
import { memoizedClassify } from './classify-cache'
import { awaitingApproval, denied } from './call-state'
import { agentCall } from './agents'
import { readShell } from './bash'
import { BROWSER_TOOL } from './call-kind'
import { imageRead } from './images'
import { changed, pending } from './classify-change'
import { mcpToolOf, toolLabelOf } from './mcp'
import { memoryCall } from './memory'
import { EDetail, EGather, EToolClass, type Classification, type Classified } from './kinds'
import {
  bareHostOf,
  commandLabel,
  detailOf,
  hostOf,
  inputOf,
  lineCount,
  num,
  outputOf,
  records,
  relativise,
  str,
  strings,
  targetOf,
} from './reading'

const MCP_SEPARATOR = '__'

function gatheredByName(args: { call: ToolCall; cwd: string }): Classified | null {
  const { call } = args
  const output = outputOf(call)
  const found = targetOf(args)
  const target = found ?? call.name

  if (call.name === 'image_generate') {
    const generated = imageRead({ ...args, verb: 'Generated' })
    if (generated !== null) return generated
  }

  if (call.name === 'read') {
    const picture = imageRead(args)
    if (picture !== null) return picture

    const path = relativise(str(output.path) ?? target, args.cwd)
    const lines = num(output.lines) ?? lineCount(call.modelText)
    return {
      klass: EToolClass.Gathered,
      gather: EGather.Read,
      target: pathTarget(path, EPathAction.Read),
      failed: false,
      measure: countOf(ECountUnit.Line, lines),
      metric: lines,
      detail: EDetail.File,
    }
  }

  if (call.name === 'grep') {
    const matches = strings(output.matches).length
    return {
      klass: EToolClass.Gathered,
      gather: EGather.Search,
      target:
        found === undefined ? textTarget(target) : { kind: ETargetKind.Pattern, value: target },
      failed: false,
      measure: countOf(ECountUnit.Match, matches),
      metric: matches,
      detail: EDetail.Matches,
    }
  }

  if (call.name === 'glob') {
    const paths = strings(output.paths).length
    return {
      klass: EToolClass.Gathered,
      gather: EGather.List,
      target: found === undefined ? textTarget(target) : { kind: ETargetKind.Match, value: target },
      failed: false,
      measure: countOf(ECountUnit.Path, paths),
      metric: null,
      detail: EDetail.Paths,
    }
  }

  if (call.name === 'web_fetch') {
    const host = hostOf(str(output.finalUrl) ?? str(inputOf(call).url) ?? '')
    const matched = num(output.matched)
    return {
      klass: EToolClass.Gathered,
      gather: EGather.Browse,
      target: { kind: ETargetKind.Url, value: host },
      failed: false,
      measure:
        matched === undefined
          ? statusOf(output.truncated === true ? EStatus.Cut : EStatus.Read)
          : countOf(ECountUnit.Match, matched),
      metric: null,
      detail: EDetail.Page,
    }
  }

  if (call.name === 'web_search') {
    const query = str(inputOf(call).query) ?? target
    const results = records(output.results).length
    return {
      klass: EToolClass.Gathered,
      gather: EGather.Browse,
      target: { kind: ETargetKind.Query, value: query },
      failed: false,
      measure: countOf(ECountUnit.Result, results),
      metric: null,
      detail: EDetail.Results,
    }
  }

  if (call.name === 'shell_output' || call.name === 'shell_list') {
    const quiet = detailOf(call).join('').trim().length === 0
    return {
      klass: EToolClass.Gathered,
      gather: EGather.Watch,
      target: found === undefined ? textTarget(target) : { kind: ETargetKind.Shell, value: target },
      failed: false,
      measure: quiet
        ? statusOf(EStatus.Quiet)
        : countOf(ECountUnit.Line, lineCount(str(output.text) ?? '')),
      metric: null,
      detail: EDetail.Output,
    }
  }

  return null
}

function advisorCall(call: ToolCall): Classified {
  const pending = call.state === ECallState.Pending
  const ok = call.state === ECallState.Ok

  return {
    klass: EToolClass.External,
    gather: null,
    target: {
      kind: ETargetKind.Advisor,
      action: pending ? EAdvisorAction.Asking : EAdvisorAction.Asked,
    },
    failed: !pending && !ok,
    measure: pending ? NO_MEASURE : statusOf(ok ? EStatus.Done : EStatus.Failed),
    metric: null,
    detail: EDetail.Output,
  }
}

export function classifyUncached(args: { call: ToolCall; cwd: string }): Classification {
  const reading = readCall(args)
  const { call } = args
  const line =
    call.state === ECallState.AwaitingApproval
      ? `Waiting on you ${cloudTargetLineOf(reading.target)}`
      : call.state === ECallState.Denied
        ? cloudRefusedLineOf(reading.target, call.name)
        : cloudTargetLineOf(reading.target)
  const alone = cloudTargetAloneOf(reading.target)

  return {
    ...reading,
    line,
    ...(alone === undefined ? {} : { alone }),
    note: cloudNoteOf(reading.measure),
  }
}

export function classify(args: { call: ToolCall; cwd: string }): Classification {
  return memoizedClassify({ ...args, compute: classifyUncached })
}

function readCall(args: { call: ToolCall; cwd: string }): Classified {
  const { call } = args
  const mcp = mcpOf(call.name)

  if (call.state === ECallState.Denied) return denied(args)
  if (call.state === ECallState.AwaitingApproval) return awaitingApproval(args)
  if (call.name === 'advisor') return marked(advisorCall(call), mcp)
  if (call.state === ECallState.Pending) return marked(pending(args), mcp)

  const settled = settledCall(args)
  if (call.state !== ECallState.Failed || call.note === null) return marked(settled, mcp)

  /**
   * A call the tool itself refused to complete reads as the call it WAS, crossed out in red — not
   * as a second sentence about the failure. There is no output to open onto, so the only thing the
   * panel can show is the sentence the model was handed.
   */
  return marked(
    { ...settled, failed: true, measure: statusOf(EStatus.Failed), detail: EDetail.Reason },
    mcp,
  )
}

/** The server and tool an MCP call belongs to, in the words a row shows them. */
function mcpOf(name: string): Classification['mcp'] {
  const tool = mcpToolOf(name)
  if (tool === null) return undefined
  return { server: mcpServerTitleOf(tool.server), key: tool.server, tool: toolLabelOf(tool.tool) }
}

const marked = (classification: Classified, mcp: Classification['mcp']): Classified =>
  mcp === undefined
    ? classification
    : {
        ...classification,
        target: { kind: ETargetKind.Mcp, server: mcp.server, value: mcp.tool },
        mcp,
      }

function browserCall(call: ToolCall): Classified {
  const host = bareHostOf(str(outputOf(call).host))
  const ok = call.state === ECallState.Ok && outputOf(call).ok !== false
  return {
    klass: EToolClass.External,
    gather: null,
    target: { kind: ETargetKind.Browser, ...(host === undefined ? {} : { value: host }) },
    failed: !ok,
    measure: statusOf(ok ? EStatus.Done : EStatus.Failed),
    metric: null,
    detail: EDetail.Output,
  }
}

/** A call that settled — every state but denied, awaiting approval and still running. */
function settledCall(args: { call: ToolCall; cwd: string }): Classified {
  const { call } = args

  if (call.name.includes(MCP_SEPARATOR)) {
    const mcp = mcpOf(call.name)
    return {
      klass: EToolClass.External,
      gather: null,
      target:
        mcp === undefined
          ? { kind: ETargetKind.Tool, value: call.name }
          : { kind: ETargetKind.Mcp, server: mcp.server, value: mcp.tool },
      failed: call.state !== ECallState.Ok,
      measure: statusOf(call.state === ECallState.Ok ? EStatus.Done : EStatus.Failed),
      metric: null,
      detail: EDetail.Output,
    }
  }

  const remembered = memoryCall(call)
  if (remembered !== null) return remembered

  if (call.name === 'edit' || call.name === 'multi_edit' || call.name === 'write') {
    return changed(args)
  }

  if (call.name === 'bash') {
    const output = outputOf(call)
    const exitCode = num(output.exitCode) ?? null
    return readShell({
      command: str(output.command) ?? str(inputOf(call).command) ?? commandLabel(call),
      description: str(inputOf(call).description) ?? '',
      stdout: str(output.stdout) ?? '',
      exitCode,
      ok: call.state === ECallState.Ok && (exitCode ?? 0) === 0,
      backgrounded: output.backgrounded === true,
      shellId: str(output.shellId),
    })
  }

  const byName = gatheredByName(args)
  if (byName !== null) return byName

  if (call.name === BROWSER_TOOL) {
    return browserCall(call)
  }

  if (call.name === 'shell_kill') {
    const killed = targetOf(args)
    return {
      klass: EToolClass.Command,
      gather: null,
      target: {
        kind: ETargetKind.Kill,
        ...(killed === undefined ? {} : { value: killed }),
      },
      failed: call.state !== ECallState.Ok,
      measure: statusOf(call.state === ECallState.Ok ? EStatus.Killed : EStatus.Failed),
      metric: null,
      detail: EDetail.None,
    }
  }

  if (call.name === 'task_write') {
    return {
      klass: EToolClass.Plan,
      gather: null,
      target: { kind: ETargetKind.Plan },
      failed: false,
      measure: countOf(ECountUnit.Task, records(outputOf(call).tasks).length),
      metric: null,
      detail: EDetail.Plan,
    }
  }

  if (call.name === 'skill') {
    const named = str(outputOf(call).name) ?? targetOf(args)
    const lines = lineCount(detailOf(call).join('\n'))
    return {
      klass: EToolClass.External,
      gather: null,
      target: { kind: ETargetKind.Skill, ...(named === undefined ? {} : { value: named }) },
      failed: call.state !== ECallState.Ok,
      measure:
        call.state === ECallState.Ok ? countOf(ECountUnit.Line, lines) : statusOf(EStatus.Failed),
      metric: lines,
      detail: EDetail.File,
    }
  }

  const child = agentCall(args)
  if (child !== null) return child

  return {
    klass: EToolClass.External,
    gather: null,
    target: { kind: ETargetKind.Tool, value: call.name },
    failed: call.state !== ECallState.Ok,
    measure: statusOf(call.state === ECallState.Ok ? EStatus.Done : EStatus.Failed),
    metric: null,
    detail: detailOf(call).length > 0 ? EDetail.Output : EDetail.None,
  }
}
