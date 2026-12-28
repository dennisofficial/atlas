/**
 * A call to a tool an MCP server owns, read as the server and the tool within it.
 *
 * The registry names them `mcp__<server>__<tool>`, which is a roster key rather than something a
 * reader should meet. The row says `Paper Get guide`, and the letter tile beside it says which
 * server it was — so the name is parsed once, here, and both surfaces render the pieces.
 */

const MCP_PREFIX = 'mcp__'
const MCP_SEPARATOR = '__'

/** The raw halves of the name, before either is made fit to read. */
export type McpTool = { server: string; tool: string }

/** `mcp__wispr-flow__get_basic_info` → `{ server: 'wispr-flow', tool: 'get_basic_info' }`. */
export function mcpToolOf(name: string): McpTool | null {
  if (!name.startsWith(MCP_PREFIX)) return null

  const rest = name.slice(MCP_PREFIX.length)
  const at = rest.indexOf(MCP_SEPARATOR)
  if (at <= 0) return null

  const server = rest.slice(0, at)
  const tool = rest.slice(at + MCP_SEPARATOR.length)
  if (tool.length === 0) return null

  return { server, tool }
}

const wordsOf = (name: string): string[] => name.split(/[-_\s]+/).filter((word) => word.length > 0)

/** A word already carrying a capital is somebody's name — `Posthog` stays `Posthog`. */
const capitalised = (word: string): string =>
  word[0] === word[0]?.toUpperCase() ? word : `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`

/** `get_basic_info` reads as a sentence, not as a roster key: `Get basic info`. */
export function toolLabelOf(tool: string): string {
  const [first, ...rest] = wordsOf(tool)
  if (first === undefined) return tool
  return [capitalised(first), ...rest].join(' ')
}

/** What a call row says in place of its elapsed time while its task runs on the server. */
export const MCP_TASK_RUNNING_NOTE = 'Running on the server'

export type McpTaskCall = { toolCallId: string }

const NO_OPEN_TASKS: ReadonlySet<string> = new Set()

let heldOpenTasks: { key: string; ids: ReadonlySet<string> } | null = null

/**
 * The call ids of the open tasks, as one set a consumer can compare by identity.
 *
 * A surface rebuilds its view every frame, so the set is held between frames whose tasks are the
 * same. A memoized classification then keeps its entry instead of recomputing every call.
 */
export const openTaskCallIdsOf = (tasks: readonly McpTaskCall[]): ReadonlySet<string> => {
  if (tasks.length === 0) return NO_OPEN_TASKS
  const ids = [...new Set(tasks.map((task) => task.toolCallId))].sort()
  const key = ids.join('\u0000')
  if (heldOpenTasks?.key === key) return heldOpenTasks.ids
  const opened = new Set(ids)
  heldOpenTasks = { key, ids: opened }
  return opened
}

export const isOpenTaskCall = (args: {
  callId: string | undefined
  openTaskCallIds: ReadonlySet<string> | undefined
}): boolean => args.callId !== undefined && args.openTaskCallIds?.has(args.callId) === true
