import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import { reactNativeMock, uiNativeMock } from '../../__tests__/react-native-mock'
import type { AgentModelChoice } from '../use-agent-model-choice'
import type { AgentComposer } from '../use-agent-messages'

const controlProps: string[][] = []
const composerProps: Record<string, unknown>[] = []

mock.module('react-native', reactNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)

mock.module('../../../layout/keyboard-dock', () => ({
  KeyboardDock: ({ children }: { children: ReactNode }) => createElement('div', null, children),
}))

mock.module('../../../navigation/glass-surface', () => ({
  GlassSurface: ({ children }: { children: ReactNode }) => createElement('section', null, children),
}))

mock.module('../../composer/composer-controls', () => ({
  ComposerControls: (props: { children?: ReactNode; trailing?: ReactNode }) => {
    controlProps.push(Object.keys(props).sort())
    return createElement('div', null, props.children, props.trailing)
  },
}))

mock.module('../../composer/composer', () => ({
  Composer: ({
    children,
    trailing,
    ...props
  }: {
    children?: ReactNode
    trailing?: ReactNode
    [name: string]: unknown
  }) => {
    composerProps.push(props)
    return createElement('div', null, '[composer]', children, trailing)
  },
}))

mock.module('../../composer/context-ring', () => ({
  ContextRing: () => createElement('span', null, '[ring]'),
}))

mock.module('../session-model-controls', () => ({
  SessionModelControls: ({ fallbackLabel }: { fallbackLabel?: string }) =>
    createElement('span', null, `[model ${fallbackLabel}]`),
}))

const { AgentModelDock } = await import('../agent-model-dock')

const MODEL: AgentModelChoice = {
  models: [],
  selection: null,
  pinnedRef: 'anthropic/opus',
  label: 'Opus',
  tunable: true,
  onSelect: async () => true,
}

const STEERING: AgentComposer = {
  working: true,
  restored: undefined,
  onSend: async () => true,
  onStop: () => undefined,
}

const textOf = async (args: {
  ready: boolean
  composer?: AgentComposer
  model?: AgentModelChoice
  notice?: string
}): Promise<string> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <AgentModelDock
        ready={args.ready}
        composer={args.composer}
        model={args.model}
        context={null}
        usage={null}
        notice={args.notice}
        onLayout={() => undefined}
      />,
    )
  })
  const text = container.textContent ?? ''
  await act(async () => root.unmount())
  return text
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

describe('AgentModelDock for a nested sub-agent', () => {
  it('draws the model and the context ring, with no send, attach or dictation', async () => {
    controlProps.length = 0
    expect(await textOf({ ready: true, model: MODEL })).toBe('[model Opus][ring]')
    expect(controlProps.at(-1)).toEqual(['children', 'trailing'])
  })

  it('draws only the context ring for a sub-agent with no recorded model', async () => {
    expect(await textOf({ ready: true })).toBe('[ring]')
  })

  it('shows a failure above the controls', async () => {
    const text = await textOf({ ready: true, model: MODEL, notice: 'Nope.' })
    expect(text).toBe('Nope.[model Opus][ring]')
  })

  it('keeps a notice without the card', async () => {
    expect(await textOf({ ready: false, model: MODEL, notice: 'Nope.' })).toBe('Nope.')
    expect(await textOf({ ready: false, model: MODEL })).toBe('')
  })
})

describe('AgentModelDock for a sub-agent of the main thread', () => {
  it('draws a composer around the model and the context ring, with no attach', async () => {
    composerProps.length = 0
    const text = await textOf({ ready: true, composer: STEERING, model: MODEL, notice: 'Nope.' })

    expect(text).toBe('[composer][model Opus][ring]')
    expect(composerProps.at(-1)).toEqual({
      working: true,
      onSend: STEERING.onSend,
      onStop: STEERING.onStop,
      restored: undefined,
      refusal: 'Nope.',
      placeholder: 'Message this sub-agent…',
    })
  })

  it('draws no composer before the screen is ready', async () => {
    expect(await textOf({ ready: false, composer: STEERING })).toBe('')
  })
})
