import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import { reactNativeMock, uiNativeMock } from '../../__tests__/react-native-mock'
import type { AgentModelChoice } from '../use-agent-model-choice'

const controlProps: string[][] = []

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

const textOf = async (args: {
  card: boolean
  model?: AgentModelChoice
  notice?: string
}): Promise<string> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <AgentModelDock
        card={args.card}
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

describe('AgentModelDock', () => {
  it('draws the model and the context ring, with no send, attach or dictation', async () => {
    controlProps.length = 0
    expect(await textOf({ card: true, model: MODEL })).toBe('[model Opus][ring]')
    expect(controlProps.at(-1)).toEqual(['children', 'trailing'])
  })

  it('draws only the context ring for a sub-agent with no recorded model', async () => {
    expect(await textOf({ card: true })).toBe('[ring]')
  })

  it('shows a failure above the controls', async () => {
    const text = await textOf({ card: true, model: MODEL, notice: 'Nope.' })
    expect(text).toBe('Nope.[model Opus][ring]')
  })

  it('keeps a notice without the card', async () => {
    expect(await textOf({ card: false, model: MODEL, notice: 'Nope.' })).toBe('Nope.')
    expect(await textOf({ card: false, model: MODEL })).toBe('')
  })
})
