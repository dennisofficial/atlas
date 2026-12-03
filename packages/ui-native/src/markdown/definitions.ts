import type { DefinitionMap } from './inline'

export const FENCE = /^\s*(`{3,}|~{3,})\s*([^\s`]*)/

export const MATH_FENCE = /^ {0,3}(\${2,})\s*$/

export const MATH_OPEN = /^ {0,3}(\${2,})[ \t]*[^$]*$/

export const closesFence = ({ line, fence }: { line: string; fence: string }) => {
  const trimmed = line.trim()
  return trimmed.length >= fence.length && trimmed === fence.charAt(0).repeat(trimmed.length)
}

export const closesMath = ({ line, fence }: { line: string; fence: string }) => {
  const match = MATH_FENCE.exec(line)
  return match !== null && (match[1] ?? '').length >= fence.length
}

const DEFINITION =
  /^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*(\S+)[ \t]*(?:"[^"]*"|'[^']*'|\([^)]*\))?[ \t]*$/

export const extractDefinitions = (
  lines: readonly string[],
): { lines: string[]; definitions: DefinitionMap } => {
  const definitions = new Map<string, string>()
  let fence: string | null = null
  let math: string | null = null
  const kept = lines.map((line) => {
    if (fence !== null) {
      if (closesFence({ line, fence })) fence = null
      return line
    }
    if (math !== null) {
      if (closesMath({ line, fence: math })) math = null
      return line
    }
    const open = FENCE.exec(line)
    if (open !== null) {
      fence = open[1] ?? '```'
      return line
    }
    const formula = MATH_OPEN.exec(line)
    if (formula !== null) {
      math = formula[1] ?? '$$'
      return line
    }
    const hit = DEFINITION.exec(line)
    if (hit === null) return line
    const label = (hit[1] ?? '').trim().toLowerCase()
    const destination = hit[2]
    if (label !== '' && destination !== undefined && !definitions.has(label)) {
      definitions.set(label, destination)
    }
    return ''
  })
  return { lines: kept, definitions }
}
