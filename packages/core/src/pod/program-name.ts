const SEGMENT_SPLIT = /&&|\|\||;|\||\n/
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/
const PROGRAM = /^[A-Za-z0-9_][A-Za-z0-9._+-]*$/
const SUBCOMMAND = /^[a-z][a-z0-9-]*$/
const LEADING_NOISE = /^[({"']+/
const TRAILING_NOISE = /[)}"']+$/
const QUOTED = /['"]/
const SETUP_COMMANDS = new Set(['cd', 'export', 'source', '.', 'set', 'pushd'])
const WRAPPERS = new Set(['bunx', 'npx', 'pnpx', 'env', 'nice', 'time', 'exec', 'sudo', 'nohup'])
const TOOLS_WITH_SUBCOMMAND = new Set([
  'bun',
  'npm',
  'pnpm',
  'yarn',
  'git',
  'turbo',
  'docker',
  'cargo',
  'go',
  'gh',
])
const UNKNOWN_PROGRAM = 'other'

const isFlag = (token: string): boolean => token.startsWith('-')

const basenameOf = (token: string): string => token.slice(token.lastIndexOf('/') + 1)

const cleanOf = (token: string): string =>
  token.replace(LEADING_NOISE, '').replace(TRAILING_NOISE, '')

const withoutVersion = (name: string): string => {
  const at = name.indexOf('@')
  return at > 0 ? name.slice(0, at) : name
}

const programOfToken = (token: string): string => withoutVersion(basenameOf(cleanOf(token)))

const tokensOf = (segment: string): string[] =>
  segment
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0)

const afterTimeout = (args: { tokens: readonly string[]; from: number }): number => {
  const { tokens } = args
  let index = args.from
  while (index < tokens.length) {
    const clean = cleanOf(tokens[index] ?? '')
    if (!isFlag(clean) && !/^\d/.test(clean)) return index
    index += 1
  }
  return index
}

const headIndexOf = (tokens: readonly string[]): number | undefined => {
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (token === undefined) return undefined
    const clean = cleanOf(token)
    if (clean.length === 0) {
      index += 1
      continue
    }
    const name = basenameOf(clean)
    if (ENV_ASSIGNMENT.test(clean) || WRAPPERS.has(name)) {
      index += 1
      continue
    }
    if (name === 'timeout') {
      index = afterTimeout({ tokens, from: index + 1 })
      continue
    }
    return index
  }
  return undefined
}

const isSubcommand = (token: string): boolean =>
  !QUOTED.test(token) && SUBCOMMAND.test(cleanOf(token))

const subcommandOf = (tokens: readonly string[]): string | undefined => {
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (token === undefined) return undefined
    const clean = cleanOf(token)
    if (isFlag(clean)) {
      index += 1
      const argument = tokens[index]
      if (argument !== undefined && !isFlag(cleanOf(argument)) && !isSubcommand(argument))
        index += 1
      continue
    }
    return isSubcommand(token) ? clean : undefined
  }
  return undefined
}

const nameOfSegment = (tokens: readonly string[]): string | undefined => {
  const index = headIndexOf(tokens)
  if (index === undefined) return undefined
  const head = tokens[index]
  if (head === undefined) return undefined
  if (SETUP_COMMANDS.has(basenameOf(cleanOf(head)))) return undefined
  const program = programOfToken(head)
  if (!PROGRAM.test(program)) return undefined
  if (!TOOLS_WITH_SUBCOMMAND.has(program)) return program
  const subcommand = subcommandOf(tokens.slice(index + 1))
  return subcommand === undefined ? program : `${program} ${subcommand}`
}

export const programNameOf = (command: string): string => {
  for (const segment of command.split(SEGMENT_SPLIT)) {
    const name = nameOfSegment(tokensOf(segment))
    if (name !== undefined) return name
  }
  return UNKNOWN_PROGRAM
}
