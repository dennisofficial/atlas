import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { ERewindScope, REWIND_SCOPE_LABELS } from '@dltech/atlas-core'
import type { RewindKillRow } from '@dltech/atlas-client/session'
import { RewindDialogActions, RewindKillList } from '../rewind-dialog'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const kills: RewindKillRow[] = [
  { kind: 'agent', label: 'explore "vault audit"', running: true },
  { kind: 'shell', label: 'bun run dev', running: false },
]

const buttonNamed = (name: string) =>
  [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === name,
  )

const click = (element: Element | undefined) =>
  act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })

describe('RewindDialog', () => {
  it('lists every kill row with its running badge', () => {
    const html = renderToStaticMarkup(<RewindKillList kills={kills} />)

    expect(html).toContain('explore &quot;vault audit&quot;')
    expect(html).toContain('bun run dev')
    expect(html.match(/Running/g)?.length).toBe(1)
  })

  it('confirms with either scope and cancels through the dialog actions', async () => {
    const calls: string[] = []
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    await act(async () =>
      createRoot(container).render(
        <RewindDialogActions
          applying={false}
          onCancel={() => calls.push('cancel')}
          onConfirm={(scope) => calls.push(scope)}
        />,
      ),
    )

    await click(buttonNamed(REWIND_SCOPE_LABELS[ERewindScope.CodeAndChat]))
    await click(buttonNamed(REWIND_SCOPE_LABELS[ERewindScope.ChatOnly]))
    await click(buttonNamed('Cancel'))

    expect(calls).toEqual([ERewindScope.CodeAndChat, ERewindScope.ChatOnly, 'cancel'])
  })

  it('disables every action while applying, with code and chat first', () => {
    const html = renderToStaticMarkup(
      <RewindDialogActions applying onCancel={() => undefined} onConfirm={() => undefined} />,
    )

    const disabled = [...html.matchAll(/<button[^>]* disabled=""[^>]*>([^<]*)<\/button>/g)].map(
      (match) => match[1],
    )
    expect(disabled).toEqual([
      'Cancel',
      REWIND_SCOPE_LABELS[ERewindScope.CodeAndChat],
      REWIND_SCOPE_LABELS[ERewindScope.ChatOnly],
    ])
  })
})
