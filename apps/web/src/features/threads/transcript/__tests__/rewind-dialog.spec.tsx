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
  { kind: 'shell', label: 'bun test --filter rewind' },
  { kind: 'service', label: 'web dev server' },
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
  it('lists the running shells and services the rewind stops', () => {
    const html = renderToStaticMarkup(<RewindKillList kills={kills} />)

    expect(html).toContain('shell')
    expect(html).toContain('bun test --filter rewind')
    expect(html).toContain('service')
    expect(html).toContain('web dev server')
    expect(html).not.toContain('Running')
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
