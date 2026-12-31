import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { ApiClient } from '@dltech/atlas-api-router'
import { type AgentModel, EEffort } from '@dltech/atlas-core'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import type { IModelOption, IModelSelection } from '../../../composer/model-options'

const option = (id: string, label: string): IModelOption => ({
  id,
  label,
  provider: 'Anthropic',
  providerId: 'anthropic',
  monogram: 'A',
  efforts: ['low', 'medium', 'high'],
  context: '200k',
  rate: null,
  fast: false,
})

const MODELS = [
  option('anthropic/opus', 'Opus'),
  option('anthropic/sonnet', 'Sonnet'),
  option('anthropic/haiku', 'Haiku'),
]

mock.module('../../../composer/use-models', () => ({
  useModels: () => ({ models: MODELS, ready: true, failed: false }),
}))

const { AGENT_MODEL_FAILURE, useAgentModelChoice } = await import('../use-agent-model-choice')

type Sent = { sessionId: string; name: string; args: unknown }

const sent: Sent[] = []
const notices: (string | undefined)[] = []
let rejected = false

const api = {
  sessions: {
    command: {
      mutate: async (input: Sent) => {
        sent.push(input)
        if (rejected) throw new Error('unknown command "agent-model-set"')
        return { inboxId: sent.length }
      },
    },
  },
} as unknown as ApiClient

const recordedOf = (id: string, effort?: EEffort): AgentModel => ({
  ref: id,
  label: id,
  ...(effort === undefined ? {} : { effort }),
})

const mount = async (initial: AgentModel | undefined) => {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  let held: ReturnType<typeof useAgentModelChoice>
  const Probe = ({ recorded }: { recorded: AgentModel | undefined }) => {
    held = useAgentModelChoice({
      api,
      sessionId: 'ses_1',
      agentId: 'agent_1',
      recorded,
      onNotice: (notice) => notices.push(notice),
    })
    return null
  }
  await act(async () => root.render(<Probe recorded={initial} />))
  return {
    model: () => held,
    record: async (recorded: AgentModel) => {
      await act(async () => root.render(<Probe recorded={recorded} />))
    },
    pick: async (id: string) => {
      const model = MODELS.find((entry) => entry.id === id) as IModelOption
      const selection: IModelSelection = { model, effort: 'medium', fast: false }
      await act(async () => {
        await held?.onSelect(selection)
      })
    },
    unmount: async () => {
      await act(async () => root.unmount())
    },
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

beforeEach(() => {
  sent.length = 0
  notices.length = 0
  rejected = false
})

describe('useAgentModelChoice', () => {
  it('has nothing to choose while no model is recorded', async () => {
    const mounted = await mount(undefined)
    expect(mounted.model()).toBeUndefined()
    await mounted.unmount()
  })

  it('asks the parent session to set the model of this sub-agent', async () => {
    const mounted = await mount(recordedOf('anthropic/opus', EEffort.High))
    await mounted.pick('anthropic/sonnet')
    expect(sent).toEqual([
      {
        sessionId: 'ses_1',
        name: 'agent-model-set',
        args: { agentId: 'agent_1', model: 'anthropic/sonnet', effort: 'medium' },
      },
    ])
    await mounted.unmount()
  })

  it('keeps the latest of two picks while the first one lands', async () => {
    const mounted = await mount(recordedOf('anthropic/opus', EEffort.Medium))
    await mounted.pick('anthropic/sonnet')
    await mounted.pick('anthropic/haiku')
    await mounted.record(recordedOf('anthropic/sonnet', EEffort.Medium))
    expect(mounted.model()?.selection?.model.id).toBe('anthropic/haiku')
    await mounted.unmount()
  })

  it('follows the log again once the log carries the pick', async () => {
    const mounted = await mount(recordedOf('anthropic/opus', EEffort.Medium))
    await mounted.pick('anthropic/sonnet')
    await mounted.record(recordedOf('anthropic/sonnet', EEffort.Medium))
    await mounted.record(recordedOf('anthropic/haiku', EEffort.Medium))
    expect(mounted.model()?.selection?.model.id).toBe('anthropic/haiku')
    await mounted.unmount()
  })

  it('returns to the recorded model and says so when the request fails', async () => {
    rejected = true
    const mounted = await mount(recordedOf('anthropic/opus', EEffort.High))
    await mounted.pick('anthropic/sonnet')
    expect(mounted.model()?.selection?.model.id).toBe('anthropic/opus')
    expect(notices).toEqual([undefined, AGENT_MODEL_FAILURE])
    await mounted.unmount()
  })

  it('shows effort and fast only after a pick when the log has no effort', async () => {
    const mounted = await mount(recordedOf('anthropic/opus'))
    expect(mounted.model()?.tunable).toBe(false)
    await mounted.pick('anthropic/sonnet')
    expect(mounted.model()?.tunable).toBe(true)
    await mounted.unmount()
  })
})
