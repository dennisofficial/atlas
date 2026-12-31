import { describe, expect, test } from 'bun:test'

import { EEffort } from '@dltech/atlas-core'

import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import {
  AGENT_ID,
  awaitFooter,
  CHILD_READING,
  endedEvents,
  footerLineOf,
  MAIN_MODEL,
  MAIN_READING,
  mountWithAgents,
  ON_CHILD,
  OPUS,
  openChild,
  pushChildReading,
  SECOND_AGENT_ID,
} from './app-agent-model-harness'
import { SESSION_ID, WITHIN, type Mounted } from './app-next-harness'

const commandsOf = (mounted: Mounted) => mounted.client()?.calls.runCommand ?? []

const openSwitcher = async (mounted: Mounted): Promise<void> => {
  mounted.setup.mockInput.pressKey('p', { ctrl: true })
  await frameShowing({ setup: mounted.setup, text: 'MODEL', within: WITHIN })
}

const awaitCommands = async (mounted: Mounted, count: number): Promise<void> => {
  await frameWhen({
    setup: mounted.setup,
    holds: (frame) => commandsOf(mounted).length === count && !frame.includes('MODEL'),
    within: WITHIN,
    describe: `${count} posted commands`,
  })
}

describe('the bottom of a sub-agent view', () => {
  test('shows the sub-agent model and context, with no text field', async () => {
    const { mounted } = await mountWithAgents()

    try {
      await openChild(mounted)
      pushChildReading(mounted)

      const frame = await awaitFooter({
        mounted,
        holds: (footer) => footer.includes(CHILD_READING),
        describe: 'the child reading',
      })

      expect(footerLineOf(frame)).toContain(`${OPUS.ref} low`)
      expect(frame).not.toContain(MAIN_MODEL)
      expect(frame).not.toContain(MAIN_READING)

      await mounted.setup.mockInput.typeText('hello')
      await mounted.setup.flush()
      expect(mounted.setup.captureCharFrame()).not.toContain('hello')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('esc brings the main model and context back, and ctrl+p changes the session again', async () => {
    const { mounted, events } = await mountWithAgents()

    try {
      mounted
        .client()
        ?.pushEvents({ sessionId: SESSION_ID, events: endedEvents(events), live: true })
      await frameShowing({ setup: mounted.setup, text: '1 done', within: WITHIN })
      await openChild(mounted)
      pushChildReading(mounted)
      await frameShowing({ setup: mounted.setup, text: CHILD_READING, within: WITHIN })

      mounted.setup.mockInput.pressEscape()
      const main = await frameWhen({
        setup: mounted.setup,
        holds: (frame) => !frame.includes(ON_CHILD),
        within: WITHIN,
        describe: 'the main view',
      })

      expect(main).toContain(MAIN_MODEL)
      expect(main).toContain(MAIN_READING)
      expect(main).not.toContain(CHILD_READING)

      await openSwitcher(mounted)
      mounted.setup.mockInput.pressEnter()
      await awaitCommands(mounted, 1)

      expect(commandsOf(mounted)[0]?.name).toBe('model-set')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('drops the rotate hint from a full context, which only rotates the main thread', async () => {
    const { mounted } = await mountWithAgents()

    try {
      await openChild(mounted)
      pushChildReading(mounted, 195_000)

      const frame = await awaitFooter({
        mounted,
        holds: (footer) => footer.includes('195.0k 98%'),
        describe: 'the full child reading',
      })

      expect(footerLineOf(frame)).not.toContain('/rotate')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('shows only the context when no model was recorded', async () => {
    const { mounted } = await mountWithAgents([
      { agentId: AGENT_ID, intent: 'read the tracing tree' },
    ])

    try {
      await openChild(mounted)
      pushChildReading(mounted)

      const frame = await awaitFooter({
        mounted,
        holds: (footer) => footer.includes(CHILD_READING),
        describe: 'the child reading',
      })

      expect(footerLineOf(frame)).toBe(CHILD_READING)
      expect(frame).not.toContain('Default')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('a model recorded without an effort still picks with one', async () => {
    const { mounted } = await mountWithAgents([
      {
        agentId: AGENT_ID,
        intent: 'read the tracing tree',
        model: { ref: OPUS.ref, label: OPUS.label },
      },
    ])

    try {
      await openChild(mounted)
      pushChildReading(mounted)

      const frame = await awaitFooter({
        mounted,
        holds: (footer) => footer.includes(CHILD_READING),
        describe: 'the child reading',
      })
      expect(footerLineOf(frame).replace(/\s+/g, ' ')).toBe(`${OPUS.ref} ${CHILD_READING}`)

      await openSwitcher(mounted)
      mounted.setup.mockInput.pressEnter()
      await awaitCommands(mounted, 1)

      expect(commandsOf(mounted)[0]?.args).toEqual({
        agentId: AGENT_ID,
        model: OPUS.ref,
        effort: EEffort.Medium,
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('the sidebar names the recorded model of a sub-agent', async () => {
    const { mounted } = await mountWithAgents()

    try {
      await frameWhen({
        setup: mounted.setup,
        holds: (frame) =>
          frame
            .split('\n')
            .some((line) => line.includes('claude-opus-5-5') && !line.includes('anthropic/')),
        within: WITHIN,
        describe: 'the sidebar model line',
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('typing m in the model search does not open the message prompt', async () => {
    const { mounted } = await mountWithAgents()

    try {
      await openChild(mounted)
      await openSwitcher(mounted)
      await mounted.setup.mockInput.typeText('m')
      mounted.setup.mockInput.pressEscape()

      const frame = await frameWhen({
        setup: mounted.setup,
        holds: (text) => !text.includes('MODEL'),
        within: WITHIN,
        describe: 'the picker to close',
      })

      expect(frame).not.toContain('message:')
      expect(frame).toContain(ON_CHILD)
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('moving to another sub-agent shows its own model, not the pick of the first', async () => {
    const { mounted } = await mountWithAgents([
      { agentId: AGENT_ID, intent: 'read the tracing tree', model: OPUS },
      {
        agentId: SECOND_AGENT_ID,
        intent: 'inventory the client',
        model: { ref: 'openai/gpt-5', label: 'GPT-5', effort: EEffort.High },
      },
    ])

    try {
      const first = await openChild(mounted)
      const firstIsOpus = footerLineOf(first).includes(OPUS.ref)
      const other = firstIsOpus ? 'openai/gpt-5' : OPUS.ref

      await openSwitcher(mounted)
      mounted.setup.mockInput.pressArrow('up')
      mounted.setup.mockInput.pressEnter()
      await awaitCommands(mounted, 1)

      mounted.setup.mockInput.pressKey('g', { ctrl: true })
      await awaitFooter({
        mounted,
        holds: (footer) => footer.includes(other),
        describe: 'the model of the second sub-agent',
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)
})
