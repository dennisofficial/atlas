import type { SubAgentEnding } from './group'

const soloEnding =
  'It runs in the background. Its answer arrives as a notice that starts a turn; a failure arrives the same way.'

const groupedEnding = (count: number): string =>
  `This sub-agent is one of ${count} that you spawned in this response. You get all ${count} endings together when the last one ends. A failure reaches you at once.`

export const receiptTextOf = (args: {
  agentId: string
  threadId: string
  groupSize: number
}): string =>
  [
    'Started a sub-agent.',
    `${args.agentId}  ${args.threadId}`,
    args.groupSize >= 2 ? groupedEnding(args.groupSize) : soloEnding,
  ].join('\n')

const endingLineOf = (ending: SubAgentEnding): string =>
  ending.clean ? `${ending.agentId} finished: ${ending.text}` : `${ending.agentId} ${ending.text}`

export const endingsTextOf = (endings: readonly SubAgentEnding[]): string => {
  const [first] = endings
  if (first === undefined) return 'No sub-agent ended.'
  if (endings.length === 1) {
    return first.clean
      ? `Sub-agent ${first.agentId} finished:\n${first.text}`
      : `Sub-agent ${first.agentId} ${first.text}`
  }
  return `${endings.length} sub-agents finished.\n${endings.map(endingLineOf).join('\n')}`
}
