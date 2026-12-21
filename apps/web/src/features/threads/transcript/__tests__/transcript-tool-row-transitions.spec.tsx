import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import { loadHighlighter } from '@dltech/atlas-ui/lib/highlighter'

import { ThreadPanelProvider, type ThreadPanelValue } from '../../panel/thread-panel-context'
import { ToolRow } from '../transcript-tool-row'

beforeAll(async () => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await loadHighlighter('typescript')
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const panel: ThreadPanelValue = {
  threadId: 'thr_1',
  loaded: true,
  error: null,
  working: false,
  changesPath: undefined,
  agentId: undefined,
  openChanges: () => undefined,
  openAgent: () => undefined,
  openDetails: () => undefined,
  clearAgent: () => undefined,
  contextPath: undefined,
  openContextFile: () => undefined,
  closeContextFile: () => undefined,
  closePanel: () => undefined,
}

const row = (call: Parameters<typeof ToolRow>[0]['call']) => (
  <ThreadPanelProvider value={panel}>
    <ToolRow call={call} onOpenChanges={null} />
  </ThreadPanelProvider>
)

const mount = async (element: React.ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(element)
  })
  return root
}

describe('ToolRow transitions', () => {
  it('opens a running row when its failure arrives', async () => {
    const root = await mount(
      row({ id: 'c1', kind: EToolKind.Shell, state: EToolState.Running, label: 'bash' }),
    )

    await act(async () =>
      root.render(
        row({
          id: 'c1',
          kind: EToolKind.Shell,
          state: EToolState.Error,
          label: 'bash',
          errorText: 'oops',
        }),
      ),
    )

    expect(document.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe(
      'true',
    )
    await act(async () => root.unmount())
  })

  it('rotates the chevron from the named group variant', async () => {
    await mount(
      row({
        id: 'c1',
        kind: EToolKind.Shell,
        state: EToolState.Done,
        label: 'bash',
        output: 'ok',
      }),
    )

    const icons = [...document.querySelectorAll('[data-slot="trace-icon"]')]
    expect(
      icons.some((icon) => icon.className.includes('group-aria-expanded/trace:rotate-90')),
    ).toBe(true)
    expect(icons.some((icon) => icon.className.includes('group-aria-expanded:rotate-90'))).toBe(
      false,
    )
  })
})
