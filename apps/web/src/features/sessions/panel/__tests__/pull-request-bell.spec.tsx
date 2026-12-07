import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { Row } from '../details/rows'
import { PullRequestBell } from '../details/pull-request-bell'
import type { BellCommand } from '@dltech/atlas-session-details'
import { SessionPaneProvider, type SessionPaneValue } from '../pane-value'
import { paneValueFixture, populatedPaneValue, pullRequestFixture } from './fixture'

let root: Root
let container: HTMLDivElement
beforeEach(async () => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await unregisterDom()
})

type Sent = { sessionId: string; command: BellCommand }

const clickBell = async (value: SessionPaneValue): Promise<Sent[]> => {
  const sent: Sent[] = []
  await act(async () =>
    root.render(
      <SessionPaneProvider value={value}>
        <Row
          leading={null}
          title="Pull request"
          actionsVisible={value.view.subscriptionRows.length > 0}
          actions={
            <PullRequestBell
              entry={pullRequestFixture}
              run={async (args) => {
                sent.push(args)
              }}
            />
          }
        />
      </SessionPaneProvider>,
    ),
  )
  await act(async () => {
    ;(container.querySelector('button') as HTMLElement).click()
  })
  return sent
}

describe('PullRequestBell', () => {
  it('subscribes the pull request when the session does not follow it', async () => {
    const sent = await clickBell(
      paneValueFixture({ view: { ...populatedPaneValue().view, subscriptionRows: [] } }),
    )
    expect(container.querySelector('[data-row-actions]')?.className).toContain('hidden')
    expect(container.querySelector('[data-row-actions]')?.className).toContain(
      'group-focus-within:flex',
    )
    expect(container.querySelector('[data-row-actions]')?.className).toContain(
      '[@media(hover:none)]:flex',
    )
    expect(sent).toEqual([
      {
        sessionId: 'ses-1',
        command: {
          name: 'subscribe',
          provider: 'github.pull-request',
          target: 'owner/atlas#7',
        },
      },
    ])
  })

  it('unsubscribes the pull request when the session follows it', async () => {
    const sent = await clickBell(populatedPaneValue())
    expect(container.querySelector('[data-row-actions]')?.className).not.toContain('hidden')
    expect(container.querySelector('button')?.getAttribute('aria-pressed')).toBe('true')
    expect(sent).toEqual([
      { sessionId: 'ses-1', command: { name: 'unsubscribe', subscriptionId: 'sub_7' } },
    ])
  })

  it('labels the bell by whether the session follows the pull request', async () => {
    await clickBell(
      paneValueFixture({ view: { ...populatedPaneValue().view, subscriptionRows: [] } }),
    )
    const button = container.querySelector('button')
    expect(button?.getAttribute('aria-pressed')).toBe('false')
    expect(button?.getAttribute('aria-label')).toBe('Subscribe to #7')
  })

  it('stays disabled until the command settles', async () => {
    let settle = () => {}
    const pending = new Promise<void>((resolve) => {
      settle = resolve
    })
    await act(async () =>
      root.render(
        <SessionPaneProvider value={populatedPaneValue()}>
          <PullRequestBell entry={pullRequestFixture} run={() => pending} />
        </SessionPaneProvider>,
      ),
    )
    const button = () => container.querySelector('button') as HTMLButtonElement
    expect(button().getAttribute('aria-label')).toBe('Unsubscribe from #7')
    await act(async () => button().click())
    expect(button().disabled).toBe(true)
    await act(async () => settle())
    expect(button().disabled).toBe(false)
  })
})
