import { ECallState, toolViewOf, type ToolCallInput } from '@dltech/atlas-tool-view'

import { toolCallOf } from './adapter'
import { toolItemOf } from './item'

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

const recordOf = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const pathOf = (record: Record<string, unknown>): string | undefined =>
  textOf(record['path']) ?? textOf(record['file_path']) ?? textOf(record['filePath'])

const TITLE_MAX_CHARS = 120

const clipped = (text: string): string =>
  text.length > TITLE_MAX_CHARS ? `${text.slice(0, TITLE_MAX_CHARS - 1)}…` : text

const NEEDS_PATH: ReadonlySet<string> = new Set(['read', 'write', 'edit', 'multi_edit'])

const mcpTitleOf = (name: string): string | undefined => {
  if (!name.startsWith('mcp__')) return undefined
  const [server, ...rest] = name.slice('mcp__'.length).split('__')
  if (server === undefined || server === '') return undefined
  return rest.length === 0 ? server : `${server} ${rest.join(' ')}`
}

const LABELS: Readonly<Record<string, string>> = {
  bash: 'bash',
  read: 'read',
  write: 'write',
  edit: 'edit',
  multi_edit: 'multi edit',
  grep: 'grep',
  glob: 'glob',
  web_search: 'web search',
  web_fetch: 'web fetch',
  agent_spawn: 'spawn sub-agent',
  final_answer: 'final answer',
}

const displayNameOf = (name: string): string => mcpTitleOf(name) ?? LABELS[name] ?? name

const summaryOf = (value: unknown): string | undefined => {
  if (typeof value === 'string') return textOf(value)
  const record = recordOf(value)
  return record === undefined ? undefined : textOf(record['summary'])
}

export const sdkTitleOf = (call: ToolCallInput): string => {
  const record = recordOf(call.input)
  if (record === undefined) return displayNameOf(call.name)
  const command = textOf(record['command'])
  if (call.name === 'bash' && command !== undefined) return clipped(oneLine(command))
  const path = pathOf(record)
  if (path !== undefined && NEEDS_PATH.has(call.name)) return clipped(oneLine(path))
  const pattern = textOf(record['pattern'])
  if (pattern !== undefined && (call.name === 'grep' || call.name === 'glob'))
    return clipped(oneLine(pattern))
  const query = textOf(record['query'])
  if (query !== undefined && call.name === 'web_search') return clipped(oneLine(query))
  const url = textOf(record['url'])
  if (url !== undefined && call.name === 'web_fetch') return clipped(oneLine(url))
  const brief = textOf(record['brief'])
  if (brief !== undefined && call.name === 'agent_spawn') return clipped(oneLine(brief))
  return displayNameOf(call.name)
}

export const toolTitleOf = (item: unknown): string => {
  const tool = toolItemOf(item)
  if (tool === undefined) return ''
  const call = toolCallOf(item)
  if (call === undefined) return ''

  if (tool.mark?.input === 'summary') {
    const summary = summaryOf(tool.input)
    if (summary !== undefined) return clipped(oneLine(summary))
  }
  return sdkTitleOf(call)
}

enum EToolAction {
  Command = 'command',
  Read = 'read',
  Search = 'search',
  Write = 'write',
  Edit = 'edit',
  WebSearch = 'web-search',
  Fetch = 'fetch',
  Spawn = 'spawn',
  Tool = 'tool',
}

const ACTIONS: Readonly<Record<string, EToolAction>> = {
  bash: EToolAction.Command,
  read: EToolAction.Read,
  grep: EToolAction.Search,
  glob: EToolAction.Search,
  write: EToolAction.Write,
  edit: EToolAction.Edit,
  multi_edit: EToolAction.Edit,
  web_search: EToolAction.WebSearch,
  web_fetch: EToolAction.Fetch,
  agent_spawn: EToolAction.Spawn,
}

const ORDER: readonly EToolAction[] = [
  EToolAction.Command,
  EToolAction.Read,
  EToolAction.Search,
  EToolAction.Write,
  EToolAction.Edit,
  EToolAction.WebSearch,
  EToolAction.Fetch,
  EToolAction.Spawn,
  EToolAction.Tool,
]

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

const phraseOf = (action: EToolAction, count: number): string => {
  switch (action) {
    case EToolAction.Command:
      return `ran ${plural(count, 'command', 'commands')}`
    case EToolAction.Read:
      return `read ${plural(count, 'file', 'files')}`
    case EToolAction.Search:
      return `searched ${plural(count, 'time', 'times')}`
    case EToolAction.Write:
      return `wrote ${plural(count, 'file', 'files')}`
    case EToolAction.Edit:
      return `edited ${plural(count, 'file', 'files')}`
    case EToolAction.WebSearch:
      return `searched the web ${plural(count, 'time', 'times')}`
    case EToolAction.Fetch:
      return `fetched ${plural(count, 'page', 'pages')}`
    case EToolAction.Spawn:
      return `spawned ${plural(count, 'sub-agent', 'sub-agents')}`
    case EToolAction.Tool:
      return `called ${plural(count, 'tool', 'tools')}`
  }
}

type Counting = { action: EToolAction; failed: boolean }

const countingOf = (call: ToolCallInput): Counting => ({
  action: ACTIONS[call.name] ?? EToolAction.Tool,
  failed: call.state === ECallState.Failed || toolViewOf({ call }).failed,
})

export const toolGroupSummaryOf = (items: readonly unknown[]): string => {
  const calls = new Map<string, Counting>()
  const standalone: Counting[] = []

  for (const item of items) {
    const tool = toolItemOf(item)
    if (tool === undefined || tool.name === 'final_answer') continue
    const call = toolCallOf(item)
    if (call === undefined) continue
    const counting = countingOf(call)
    if (tool.callId === undefined) {
      standalone.push(counting)
      continue
    }
    const key = `${tool.threadId ?? ''}:${tool.callId}`
    const existing = calls.get(key)
    calls.set(key, {
      action: existing?.action ?? counting.action,
      failed: (existing?.failed ?? false) || counting.failed,
    })
  }

  const counts = new Map<EToolAction, number>()
  let failed = 0
  for (const call of [...calls.values(), ...standalone]) {
    counts.set(call.action, (counts.get(call.action) ?? 0) + 1)
    if (call.failed) failed += 1
  }
  const parts = ORDER.flatMap((action) => {
    const count = counts.get(action)
    return count === undefined || count === 0 ? [] : [phraseOf(action, count)]
  })
  if (failed > 0) parts.push(`${failed} failed`)
  return parts.join(', ')
}
