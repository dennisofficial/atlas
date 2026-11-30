import type { RecordEvent } from '../../event'
import { ESandboxWakeOutcome } from '../../sandbox-wake'
import { chainBodies, generateLog } from './log-corpus'

export const goldenLogOf = (): RecordEvent[] => {
  const base = generateLog({ seed: 7, turns: 14, edits: true })
  const extras = chainBodies([
    { type: 'input-withdrawn', inboxId: 900 },
    { type: 'input-refused', inboxId: 901, reason: 'no' },
    { type: 'idle-released', inboxHead: 3 },
    { type: 'context-changed', paths: ['a.md'] },
    { type: 'resource-loaded', resource: 'memory', fingerprint: 'fp', value: { text: 'v' } },
    { type: 'workspace-prepared', instanceId: 'inst-golden' },
    { type: 'sandbox-wake-started', wakeId: 'w1', provider: 'agent37' },
    {
      type: 'sandbox-wake-ended',
      wakeId: 'w1',
      outcome: ESandboxWakeOutcome.Failed,
      durationMs: 4,
      inboxHead: 2,
    },
    { type: 'workspace-prepare-failed', reason: 'r', inboxHead: 1 },
    { type: 'session-start-failed', reason: 'r', inboxHead: 1, permanent: false },
  ])
  const first = base.at(-1)
  return [
    ...base,
    ...extras.map((event, index) => ({
      ...event,
      seq: (first?.seq ?? 0) + index + 1,
      id: `${event.threadId}:${(first?.seq ?? 0) + index + 1}` as typeof event.id,
    })),
  ]
}
