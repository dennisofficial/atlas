import { oneLine } from '../text/one-line'

const QUOTED_INTENT_CHARACTERS = 120

const ELLIPSIS = '…'

function clippedIntent(intent: string): string {
  const single = oneLine(intent)
  return single.length <= QUOTED_INTENT_CHARACTERS
    ? single
    : `${single.slice(0, QUOTED_INTENT_CHARACTERS)}${ELLIPSIS}`
}

export function agentLabel(args: { agentType: string; intent: string }): string {
  const intent = clippedIntent(args.intent)
  return intent === '' ? args.agentType : `${args.agentType} "${intent}"`
}
