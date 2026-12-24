import {
  detectLineEnding,
  endingOfRegion,
  lineEndingAgnosticPattern,
  toLf,
  withLineEnding,
} from './file-text'

export enum EEditFault {
  NotFound = 'not-found',
  Ambiguous = 'ambiguous',
  Unchanged = 'unchanged',
}

export const editFaultDetail = (fault: EEditFault) => ({ 'edit.fault': fault })

export type Replacement =
  | { ok: true; content: string }
  | { ok: false; reason: string; fault: EEditFault }

export function replaceInContent(args: {
  content: string
  oldString: string
  newString: string
  replaceAll: boolean
}): Replacement {
  const pattern = lineEndingAgnosticPattern(args.oldString)

  const matches = [...args.content.matchAll(new RegExp(pattern, 'g'))].length
  if (matches === 0) {
    return {
      ok: false,
      reason: `String to replace not found in file.\nString: ${args.oldString}`,
      fault: EEditFault.NotFound,
    }
  }
  if (matches > 1 && !args.replaceAll) {
    return {
      ok: false,
      reason: `Found ${matches} matches of the string to replace, but replaceAll is false. To replace all occurrences, set replaceAll to true. To replace only one occurrence, please provide more context to uniquely identify the instance.\nString: ${args.oldString}`,
      fault: EEditFault.Ambiguous,
    }
  }

  const fallback = detectLineEnding(args.content)
  const replacement = toLf(args.newString)
  const rewritten = args.content.replace(
    new RegExp(pattern, args.replaceAll ? 'g' : ''),
    (region) =>
      withLineEnding({ content: replacement, ending: endingOfRegion({ region, fallback }) }),
  )

  if (rewritten === args.content) {
    return {
      ok: false,
      reason: 'oldString and newString are identical; the file would not change.',
      fault: EEditFault.Unchanged,
    }
  }

  return { ok: true, content: rewritten }
}
