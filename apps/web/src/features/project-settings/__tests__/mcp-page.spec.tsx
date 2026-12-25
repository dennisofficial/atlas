import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactNode } from 'react'
import type { Root } from 'react-dom/client'

import type { McpRow } from '@dltech/atlas-client/settings'
import { EMcpTransportKind } from '@dltech/atlas-wire/web'

import { ServerRow } from '../mcp-page'

const WISPR: McpRow = {
  id: 'wispr-flow',
  kind: EMcpTransportKind.Http,
  target: 'https://api.wisprflow.ai/mcp',
  enabled: true,
}

const noMove = { branches: [], move: async () => {} }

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

describe('the project MCP server row', () => {
  it('names the server by its display name above the target line', async () => {
    const view = await render(
      <ServerRow
        server={WISPR}
        onToggle={() => {}}
        onRemove={() => {}}
        move={noMove}
        auth={null}
      />,
    )

    expect(view.textContent).toContain('Wispr Flow')
    expect(view.textContent).not.toContain('wispr-flow')
    expect(view.textContent).toContain('https://api.wisprflow.ai/mcp')
  })

  it('labels its controls with the display name', async () => {
    const view = await render(
      <ServerRow
        server={WISPR}
        onToggle={() => {}}
        onRemove={() => {}}
        move={noMove}
        auth={null}
      />,
    )

    expect(view.querySelector('[aria-label="Enable Wispr Flow"]')).not.toBeNull()
    expect(view.querySelector('[aria-label="Actions for Wispr Flow"]')).not.toBeNull()
  })
})
