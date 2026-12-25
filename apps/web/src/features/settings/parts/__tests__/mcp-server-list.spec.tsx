import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, type ReactNode } from 'react'
import type { Root } from 'react-dom/client'

import { EMcpAuthState } from '../../data/shared/mcp-oauth'
import type { McpMove } from '../../data/shared/use-mcp-move'
import type { McpOauth } from '../../data/shared/use-mcp-oauth'
import { EMcpTransport, type McpServer } from '../../fixtures/settings-mcp'
import { McpServerList } from '../mcp-server-list'

const PERSONAL_TARGET = { name: 'Personal', scope: { kind: 'user' as const } }

const noMove = { branches: [], move: async () => {} }

const WISPR: McpServer = {
  id: 'wispr-flow',
  transport: EMcpTransport.Http,
  target: 'https://api.wisprflow.ai/mcp',
  enabled: true,
}

const auth: McpOauth = {
  cloudServer: () => undefined,
  stateOf: () => EMcpAuthState.SignedIn,
  isBusy: () => false,
  signIn: () => {},
  signOut: () => {},
  reload: () => {},
}

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
})

async function render(node: ReactNode): Promise<HTMLDivElement> {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () => mounted.render(node))
  return container
}

describe('McpServerList', () => {
  it('names a server by its display name and keeps the target as the muted line', async () => {
    const view = await render(
      <McpServerList
        servers={[WISPR]}
        onToggle={() => {}}
        onRemove={() => {}}
        move={noMove}
        auth={auth}
      />,
    )

    expect(view.textContent).toContain('Wispr Flow')
    expect(view.textContent).not.toContain('wispr-flow')
    expect(view.textContent).toContain('https://api.wisprflow.ai/mcp')
  })

  it('labels the controls with the display name and acts on the id', async () => {
    const onToggle = mock(() => {})
    const view = await render(
      <McpServerList
        servers={[WISPR]}
        onToggle={onToggle}
        onRemove={() => {}}
        move={noMove}
        auth={auth}
      />,
    )

    const toggle = view.querySelector('[aria-label="Enable Wispr Flow"]')
    expect(toggle).not.toBeNull()
    expect(view.querySelector('[aria-label="Wispr Flow actions"]')).not.toBeNull()

    await act(async () => {
      toggle?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(onToggle).toHaveBeenCalledWith({ id: 'wispr-flow', enabled: false })
  })

  it('offers Move to in the row menu only when there is somewhere to move', async () => {
    const openMenu = async (branches: McpMove['branches']): Promise<string> => {
      const view = await render(
        <McpServerList
          servers={[WISPR]}
          onToggle={() => {}}
          onRemove={() => {}}
          move={{ ...noMove, branches }}
          auth={auth}
        />,
      )
      await act(async () => {
        view
          .querySelector('[aria-label="Wispr Flow actions"]')
          ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      })
      return document.body.textContent ?? ''
    }

    const withoutTargets = await openMenu([])
    expect(withoutTargets).toContain('Remove')
    expect(withoutTargets).not.toContain('Move to')
    const mounted = root
    await act(async () => mounted?.unmount())

    expect(await openMenu([{ label: 'Personal', targets: [PERSONAL_TARGET] }])).toContain('Move to')
  })
})
