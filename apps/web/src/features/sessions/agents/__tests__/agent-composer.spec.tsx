import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, spyOn } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { EEffort as ECoreEffort, type AgentModel } from '@dltech/atlas-core'
import type { SessionCommandInput, SessionCommandOutput } from '@dltech/atlas-protocol'
import { EEffort } from '@dltech/atlas-ui/ai/model-selector'

import type { ModelSelection } from '@/features/threads/data/model-selection'
import * as modelPickerData from '@/features/threads/data/use-model-picker'
import * as modelPicker from '@/features/threads/model-picker'

import { sessionsApi } from '../../data/sessions-api'
import * as sessionContext from '../../session-context'

type PickerProps = Parameters<typeof modelPicker.ModelPickerControls>[0]

const RECORDED: AgentModel = {
  ref: 'anthropic/claude-sonnet-5',
  label: 'Sonnet 5',
  effort: ECoreEffort.High,
  fast: false,
}
const PICK: ModelSelection = { id: 'openai/gpt-5', effort: EEffort.Low, fast: false }
const CONTEXT = { used: 412_000, limit: 1_000_000, breakdown: [] }

let shown: PickerProps | undefined
let commands: SessionCommandInput[] = []
let answer: () => Promise<SessionCommandOutput> = async () => ({})

const spies = [
  spyOn(modelPickerData, 'useModelPicker').mockImplementation(
    () => ({}) as ReturnType<typeof modelPickerData.useModelPicker>,
  ),
  spyOn(modelPicker, 'ModelPickerControls').mockImplementation((props) => {
    shown = props
    return <span data-picker>{props.selection.id}</span>
  }),
  spyOn(sessionContext, 'SessionContext').mockImplementation(({ context }) => (
    <span data-context={context === null ? undefined : ''}>{context?.used ?? ''}</span>
  )),
  spyOn(sessionsApi, 'command').mockImplementation(async (input) => {
    commands.push(input)
    return await answer()
  }),
]

const { AgentComposer } = await import('../agent-composer')

let root: Root | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  for (const spy of spies) spy.mockRestore()
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  document.body.innerHTML = ''
  shown = undefined
  commands = []
  answer = async () => ({})
})

const render = async (props: Partial<Parameters<typeof AgentComposer>[0]> = {}) => {
  const { createRoot } = await import('react-dom/client')
  root ??= createRoot(document.body.appendChild(document.createElement('div')))
  const mounted = root
  await act(async () =>
    mounted.render(
      <AgentComposer
        sessionId="s1"
        agentId="a1"
        model={RECORDED}
        context={CONTEXT}
        steering={null}
        {...props}
      />,
    ),
  )
}

const pick = async (selection: ModelSelection) => {
  await act(async () => shown?.onSelectionChange(selection))
}

describe('the bar under a sub-agent transcript', () => {
  it('shows the model and the context, and nothing to type into, for a nested sub-agent', async () => {
    await render()
    expect(shown?.selection.id).toBe(RECORDED.ref)
    expect(document.querySelector('[data-context]')?.textContent).toBe('412000')
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.querySelector('button[aria-label="Send"]')).toBeNull()
  })

  it('sends the pick for this sub-agent and shows it at once', async () => {
    await render()
    await pick(PICK)
    expect(commands).toEqual([
      {
        sessionId: 's1',
        name: 'agent-model-set',
        args: { agentId: 'a1', model: PICK.id, effort: PICK.effort },
      },
    ])
    expect(shown?.selection).toEqual(PICK)
  })

  it('follows the log again once it records the pick', async () => {
    await render()
    await pick(PICK)
    await render({ model: { ref: PICK.id, label: 'GPT-5', effort: ECoreEffort.Low, fast: false } })
    await render({ model: RECORDED })
    expect(shown?.selection.id).toBe(RECORDED.ref)
  })

  it('goes back to the recorded model when the request fails', async () => {
    answer = async () => {
      throw new Error('offline')
    }
    await render()
    await pick(PICK)
    expect(shown?.selection.id).toBe(RECORDED.ref)
  })

  it('never carries a pick over to another sub-agent', async () => {
    await render()
    await pick(PICK)
    await render({ agentId: 'a2' })
    expect(shown?.selection.id).toBe(RECORDED.ref)
  })

  it('draws the context alone for a log with no model, and nothing with neither', async () => {
    await render({ model: undefined })
    expect(document.querySelector('[data-picker]')).toBeNull()
    expect(document.querySelector('[data-context]')).not.toBeNull()
    await render({ model: undefined, context: null })
    expect(document.querySelector('[data-agent-composer]')).toBeNull()
  })
})
