import { describe, expect, it } from 'bun:test'

import { projectedEvents } from '../../record/rotation'
import { messagesFromEvents } from '../rules/messages-from-events'
import { contextFor, log } from './log-fixture'

const textsOf = (drafts: Parameters<typeof log>[0]): readonly string[] => {
  const events = projectedEvents(log(drafts))
  const { messages } = messagesFromEvents()({ system: [], messages: [] }, contextFor({ events }))
  return messages.flatMap((entry) =>
    entry.message.role === 'user'
      ? entry.message.content.flatMap((part) => (part.type === 'text' ? [part.text] : []))
      : [],
  )
}

describe('the pending rotation notice', () => {
  it('tells the model to wait for the running sub-agents', () => {
    const texts = textsOf([
      { type: 'user-said', text: 'spawn two sub-agents' },
      {
        type: 'rotation-pending',
        agents: [
          { agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' },
          { agentId: 'agent-2', agentType: 'builder', intent: 'write the fix' },
        ],
        auto: { percent: 90 },
      },
    ])

    const notice = texts.at(-1) ?? ''
    expect(notice).toContain('The context will rotate when your sub-agents finish:')
    expect(notice).toContain('agent-1 find the callers')
    expect(notice).toContain('agent-2 write the fix')
    expect(notice).toContain('Do not continue the work. Wait for their reports.')
    expect(notice.startsWith('<system-notice kind="rotation-pending">')).toBe(true)
  })

  it('renders nothing for a pending the rotation already replaced', () => {
    const texts = textsOf([
      { type: 'user-said', text: 'spawn one sub-agent' },
      { type: 'rotation-pending', agents: [{ agentId: 'agent-1' }] },
      { type: 'rotated', handoff: 'the brief' },
    ])

    expect(texts.some((text) => text.includes('The context will rotate'))).toBe(false)
  })
})
