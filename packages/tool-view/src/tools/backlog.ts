import { ECallState, type ToolCall } from '../tool-runs'
import { EStatus, statusOf, textTarget } from '../view/target'
import { EDetail, EToolClass, type Classified } from './kinds'
import { detailOf, inputOf, num, outputOf, str } from './reading'

type Phrase = { done: string; refused: string }

const ITEM_PHRASES: Record<string, Phrase> = {
  read: { done: 'Read', refused: 'Could not read' },
  add: { done: 'Added', refused: 'Could not add' },
  update: { done: 'Updated', refused: 'Could not change' },
  claim: { done: 'Claimed', refused: 'Could not claim' },
  release: { done: 'Released', refused: 'Could not release' },
  ask: { done: 'Asked you about', refused: 'Could not ask about' },
}

const itemName = (number: number | undefined): string =>
  number === undefined ? 'a backlog item' : `backlog item #${number}`

const lineOf = (call: ToolCall): string | null => {
  const input = inputOf(call)
  const output = outputOf(call)
  const action = str(input.action)
  if (action === 'list') {
    const query = str(input.query)
    return query === undefined ? 'Listed the backlog' : `Searched the backlog for “${query}”`
  }
  const phrase = action === undefined ? undefined : ITEM_PHRASES[action]
  if (phrase === undefined) return null
  const verb = output.ok === false ? phrase.refused : phrase.done
  return `${verb} ${itemName(num(output.number) ?? num(input.item))}`
}

export function backlogCall(call: ToolCall): Classified | null {
  if (call.name !== 'backlog') return null
  const line = lineOf(call)
  if (line === null) return null
  const ok = call.state === ECallState.Ok

  return {
    klass: EToolClass.External,
    gather: null,
    target: textTarget(line),
    failed: !ok,
    measure: statusOf(ok ? EStatus.Done : EStatus.Failed),
    metric: null,
    detail: detailOf(call).length > 0 ? EDetail.Output : EDetail.None,
  }
}
