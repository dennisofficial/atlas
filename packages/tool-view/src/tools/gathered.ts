import type { ToolCall } from '../tool-runs'
import {
  ECountUnit,
  EPathAction,
  EStatus,
  ETargetKind,
  countOf,
  pathTarget,
  statusOf,
  textTarget,
} from '../view/target'
import { imageRead } from './images'
import { EDetail, EGather, EToolClass, type Classified } from './kinds'
import {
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

export function gatheredByName(args: { call: ToolCall; cwd: string }): Classified | null {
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
