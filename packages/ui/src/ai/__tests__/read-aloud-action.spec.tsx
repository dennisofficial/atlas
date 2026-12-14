import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { ReactNode } from 'react'

import { AgentMessage } from '../message'
import { EReadAloudState, ReadAloudAction } from '../read-aloud-action'

GlobalRegistrator.register()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const render = async (node: ReactNode): Promise<HTMLElement> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => createRoot(container).render(node))
  return container
}

const LABEL = {
  [EReadAloudState.Idle]: 'Read aloud',
  [EReadAloudState.Loading]: 'Read aloud',
  [EReadAloudState.Playing]: 'Pause reading',
  [EReadAloudState.Paused]: 'Resume reading',
} as const

describe('ReadAloudAction', () => {
  for (const state of Object.values(EReadAloudState)) {
    it(`labels the ${state} state and toggles`, async () => {
      const clicks: string[] = []
      const container = await render(
        <ReadAloudAction state={state} onToggle={() => clicks.push(state)} />,
      )
      const button = container.querySelector('button')
      expect(button?.getAttribute('aria-label')).toBe(LABEL[state])
      expect(button?.getAttribute('aria-pressed')).toBe(String(state === EReadAloudState.Playing))
      await act(async () => button?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
      expect(clicks).toEqual([state])
    })
  }

  it('shows a spinner while loading and static bars when paused', async () => {
    const loading = await render(
      <ReadAloudAction state={EReadAloudState.Loading} onToggle={() => {}} />,
    )
    expect(loading.querySelector('.animate-spin')).not.toBeNull()
    expect(loading.querySelector('.speech-bars')).toBeNull()

    document.body.innerHTML = ''
    const paused = await render(
      <ReadAloudAction state={EReadAloudState.Paused} onToggle={() => {}} />,
    )
    expect(paused.querySelector('.speech-bars-paused')).not.toBeNull()

    document.body.innerHTML = ''
    const playing = await render(
      <ReadAloudAction state={EReadAloudState.Playing} onToggle={() => {}} />,
    )
    expect(playing.querySelector('.speech-bars')).not.toBeNull()
    expect(playing.querySelector('.speech-bars-paused')).toBeNull()
  })
})

describe('AgentMessage read aloud', () => {
  it('puts the speaker right after copy', async () => {
    const toggles: string[] = []
    const container = await render(
      <AgentMessage
        copyText="Answer"
        readAloud={{ state: EReadAloudState.Idle, onToggle: () => toggles.push('toggle') }}
      >
        Answer
      </AgentMessage>,
    )
    const labels = [...container.querySelectorAll('button')].map((button) =>
      button.getAttribute('aria-label'),
    )
    expect(labels).toEqual(['Copy', 'Read aloud'])

    await act(async () =>
      container
        .querySelector('button[aria-label="Read aloud"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    )
    expect(toggles).toEqual(['toggle'])
  })

  it('hides the speaker while streaming', async () => {
    const container = await render(
      <AgentMessage streaming readAloud={{ state: EReadAloudState.Idle, onToggle: () => {} }}>
        Answer
      </AgentMessage>,
    )
    expect(container.querySelector('button[aria-label="Read aloud"]')).toBeNull()
  })
})
