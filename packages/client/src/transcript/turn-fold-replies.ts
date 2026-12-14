import { ETurnClosing, ETurnPart, type TurnPart } from './turn-fold'

export const RICH_STRUCTURE_RE = /(?:^#{1,6}\s+\S|^```|^\|.+\|\s*$)/m
export const LIST_ITEM_RE = /^\s*(?:[-*+]|\d+\.)\s+\S/gm
export const MIN_ANSWER_LENGTH = 180
export const MAX_HOUSEKEEPING_TOOLS = 4

const INTERIM_NARRATION_START_RE =
  /^(?:now )?(?:let me|i(?:['’]ll| will| am|['’]m) (?:now |going to )?(?:check|read|look|inspect|run|search|edit|update|fix|test|verify|start|open|create|write|build|investigate|fetch|pull|push|commit|wait|watch|review|compare|trace|find|grep|scan|query|continue|proceed|try|clean|kill|stop)|i(?:['’]m| am) (?:now |still |currently )?(?:checking|reading|looking|inspecting|running|searching|editing|updating|fixing|testing|verifying|starting|opening|creating|writing|building|investigating|fetching|pulling|pushing|committing|waiting|watching|reviewing|comparing|tracing|finding|grepping|scanning|querying|continuing|proceeding|trying|cleaning|killing|stopping))\b/i

const ANSWER_OPENER_RE =
  /^(?:now )?let me\s+(?:just |briefly )?(?:take a (?:moment|second) to )?(?:know|be (?:clear|honest|direct|upfront|explicit)|summari[sz]e|explain|clarify|recap|answer|restate|reiterate)\b/i

export const HOUSEKEEPING_TOOLS: readonly string[] = [
  'task_write',
  'subscription',
  'send_message',
  'memory',
  'archive_session',
  'agent_list',
  'shell_list',
  'worktree_list',
  'list_teammates',
  'list_sessions',
]

const isHousekeepingCall = (name: string): boolean => HOUSEKEEPING_TOOLS.includes(name)

const listItemCountOf = (text: string): number => text.match(LIST_ITEM_RE)?.length ?? 0

export const looksLikeInterimNarration = (text: string): boolean => {
  const trimmed = text.trim()
  return INTERIM_NARRATION_START_RE.test(trimmed) && !ANSWER_OPENER_RE.test(trimmed)
}

export const isShortInterimNarration = (text: string): boolean =>
  text.length < 320 &&
  !text.includes('\n\n') &&
  !RICH_STRUCTURE_RE.test(text) &&
  listItemCountOf(text) === 0 &&
  looksLikeInterimNarration(text)

export const isThinReply = (text: string): boolean =>
  text.length <= 260 && !RICH_STRUCTURE_RE.test(text) && listItemCountOf(text) < 2

const trimmedTextOf = (part: TurnPart): string =>
  part.kind === ETurnPart.Message ? part.text.trim() : ''

const lastMessageIndexAfterOnlyWork = (body: readonly TurnPart[]): number | undefined => {
  for (let index = body.length - 1; index >= 0; index -= 1) {
    const part = body[index]
    if (part?.kind !== ETurnPart.Message) continue
    const after = body.slice(index + 1)
    return after.every((next) => next.kind === ETurnPart.Work) ? index : undefined
  }
  return undefined
}

const retainedAfterOnlyWork = (args: {
  body: readonly TurnPart[]
  closing: ETurnClosing
}): number[] => {
  const index = lastMessageIndexAfterOnlyWork(args.body)
  if (index === undefined) return []
  const part = args.body[index]
  if (part === undefined) return []
  if (args.closing === ETurnClosing.Request) return [index]
  const text = trimmedTextOf(part)
  return text.length >= 120 && !isShortInterimNarration(text) ? [index] : []
}

const signOffIndex = (args: { body: readonly TurnPart[]; answer: TurnPart }): number[] => {
  const answerText = trimmedTextOf(args.answer)
  if (!isThinReply(answerText)) return []
  let housekeeping = 0
  for (let index = args.body.length - 1; index >= 0; index -= 1) {
    const part = args.body[index]
    if (part === undefined) return []
    if (part.kind === ETurnPart.Message) {
      const text = trimmedTextOf(part)
      if (text.length < MIN_ANSWER_LENGTH) continue
      const long = text.length >= answerText.length * 1.5
      return long && !isShortInterimNarration(text) ? [index] : []
    }
    if (part.kind !== ETurnPart.Work) return []
    if (part.calls.length === 0) continue
    if (!part.calls.every((call) => isHousekeepingCall(call.name))) return []
    const total = housekeeping + part.calls.length
    if (total > MAX_HOUSEKEEPING_TOOLS) return []
    housekeeping = total
  }
  return []
}

export function retainedReplyIndexes(args: {
  body: readonly TurnPart[]
  closing: ETurnClosing
  answer: TurnPart | undefined
  stopped: boolean
}): number[] {
  if (args.closing === ETurnClosing.Request || args.closing === ETurnClosing.Steer) {
    return retainedAfterOnlyWork({ body: args.body, closing: args.closing })
  }
  if (args.answer === undefined || args.stopped || args.answer.kind !== ETurnPart.Message) return []
  return signOffIndex({ body: args.body, answer: args.answer })
}
