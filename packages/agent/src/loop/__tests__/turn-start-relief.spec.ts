import { describe, expect, it } from 'bun:test'

import { toRunId, type EventDraft } from '@dltech/atlas-core'

import type { AgentIntake } from '../../intake/agent-intake'
import { InMemoryIntake } from '../../testing'
import { ETurnStatus } from '../turn-outcome'
import { rigOf, sayDraft, THREAD } from '../../__tests__/exit-fixture'

const ROTATED: EventDraft = { type: 'rotated', handoff: 'the brief of the work' }

class CountingIntake implements AgentIntake {
  prepares = 0
  onPrepare: (() => Promise<void>) | undefined
  readonly inner = new InMemoryIntake()

  prepare: AgentIntake['prepare'] = async (args) => {
    this.prepares += 1
    const hook = this.onPrepare
    this.onPrepare = undefined
    await hook?.()
    return await this.inner.prepare(args)
  }
}

const secondTurnIntakes = async (args: {
  rotatedBefore: boolean
  rotatedDuring: boolean
}): Promise<{ prepares: number; requests: string[] }> => {
  const intake = new CountingIntake()
  const rig = rigOf({
    script: [{ text: 'first answer' }, { text: 'second answer' }],
    overrides: { intake },
  })
  const appendRotated = () =>
    rig.record.append({ threadId: THREAD, runId: toRunId('relief-run'), drafts: [ROTATED] })
  await rig.runner.say({ threadId: THREAD, text: 'first question' })
  if (args.rotatedBefore) await appendRotated()
  if (args.rotatedDuring)
    intake.onPrepare = async () => {
      await appendRotated()
      intake.inner.enqueue({ drafts: [sayDraft('a note that arrived with the rotation')] })
    }
  intake.prepares = 0
  const outcome = await rig.runner.say({ threadId: THREAD, text: 'second question' })
  expect(outcome.status).toBe(ETurnStatus.Completed)
  return {
    prepares: intake.prepares,
    requests: rig.model.requests.map((request) => JSON.stringify(request.assembled)),
  }
}

describe('the turn-start relief check', () => {
  it('drains the intake as often in a thread rotated before the turn as in one never rotated', async () => {
    const plain = await secondTurnIntakes({ rotatedBefore: false, rotatedDuring: false })
    const rotated = await secondTurnIntakes({ rotatedBefore: true, rotatedDuring: false })

    expect(rotated.prepares).toBe(plain.prepares)
    expect(rotated.requests.at(-1)).toContain('the brief of the work')
  })

  it('restarts the step when a rotation lands during the turn', async () => {
    const plain = await secondTurnIntakes({ rotatedBefore: false, rotatedDuring: false })
    const rotated = await secondTurnIntakes({ rotatedBefore: false, rotatedDuring: true })

    expect(rotated.prepares).toBe(plain.prepares + 1)
    expect(rotated.requests.at(-1)).toContain('the brief of the work')
  })
})
