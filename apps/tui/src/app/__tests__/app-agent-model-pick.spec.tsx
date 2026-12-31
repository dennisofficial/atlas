import { describe, expect, test } from 'bun:test'

import { EEffort } from '@dltech/atlas-core'

import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import {
  AGENT_ID,
  awaitFooter,
  footerLineOf,
  modelSetEvents,
  mountWithAgents,
  OPUS,
  openChild,
  SONNET,
} from './app-agent-model-harness'
import { SESSION_ID, WITHIN, type Mounted } from './app-next-harness'

const GPT = { ref: 'openai/gpt-5', label: 'GPT-5', effort: EEffort.Low, fast: false }

const RENDER_GAP_MS = 200

const commandsOf = (mounted: Mounted) => mounted.client()?.calls.runCommand ?? []

const pick = async (args: {
  mounted: Mounted
  arrow: 'up' | 'down'
  count: number
}): Promise<void> => {
  const { mounted } = args
  mounted.setup.mockInput.pressKey('p', { ctrl: true })
  await frameShowing({ setup: mounted.setup, text: 'MODEL', within: WITHIN })
  mounted.setup.mockInput.pressArrow(args.arrow)
  mounted.setup.mockInput.pressEnter()
  await frameWhen({
    setup: mounted.setup,
    holds: (frame) => commandsOf(mounted).length === args.count && !frame.includes('MODEL'),
    within: WITHIN,
    describe: `${args.count} posted commands`,
  })
}

const awaitModel = (mounted: Mounted, ref: string): Promise<string> =>
  awaitFooter({
    mounted,
    holds: (footer) => footer.includes(ref),
    describe: `${ref} in the footer`,
  })

describe('ctrl+p while viewing a sub-agent', () => {
  test('opens on the sub-agent model and changes the sub-agent, not the session', async () => {
    const { mounted } = await mountWithAgents()

    try {
      await openChild(mounted)
      await pick({ mounted, arrow: 'up', count: 1 })

      expect(commandsOf(mounted)).toEqual([
        {
          sessionId: SESSION_ID,
          name: 'agent-model-set',
          args: { agentId: AGENT_ID, model: SONNET.ref, effort: EEffort.Low },
        },
      ])
      expect(footerLineOf(await awaitModel(mounted, SONNET.ref))).toContain(`${SONNET.ref} low`)
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('holds the latest pick until that one is recorded', async () => {
    const { mounted, events } = await mountWithAgents()

    try {
      await openChild(mounted)
      await pick({ mounted, arrow: 'up', count: 1 })
      await awaitModel(mounted, SONNET.ref)
      await pick({ mounted, arrow: 'down', count: 2 })
      await pick({ mounted, arrow: 'down', count: 3 })
      await awaitModel(mounted, GPT.ref)

      const first = modelSetEvents({ from: events, model: SONNET })
      mounted.client()?.pushEvents({ sessionId: SESSION_ID, events: first, live: true })
      await mounted.setup.flush()
      expect(footerLineOf(mounted.setup.captureCharFrame())).toContain(GPT.ref)

      const second = modelSetEvents({ from: first, model: GPT })
      mounted.client()?.pushEvents({ sessionId: SESSION_ID, events: second, live: true })
      await Bun.sleep(RENDER_GAP_MS)
      const third = modelSetEvents({ from: second, model: OPUS })
      mounted.client()?.pushEvents({ sessionId: SESSION_ID, events: third, live: true })

      await awaitModel(mounted, OPUS.ref)
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('a failed request drops the pick and says why', async () => {
    const { mounted } = await mountWithAgents()

    try {
      const client = mounted.client()
      if (client !== null) {
        client.api.runCommand = async (input) => {
          client.calls.runCommand.push(input)
          throw new Error('the pod said no')
        }
      }
      await openChild(mounted)
      await pick({ mounted, arrow: 'up', count: 1 })

      await frameShowing({
        setup: mounted.setup,
        text: 'could not switch the model — the pod said no',
        within: WITHIN,
      })
      await frameWhen({
        setup: mounted.setup,
        holds: (frame) => frame.includes(`${OPUS.ref} low`) && !frame.includes(SONNET.ref),
        within: WITHIN,
        describe: 'the recorded model back',
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)
})
