import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { POLLED_REPOS } from '../fixtures/repo-tracking'
import { PollingNotice } from '../polling-notice'
import { repoTrackingViewOf } from '../repo-tracking-scope'

const mount = async (node: React.ReactElement) => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(node))
  return { container, root }
}

beforeAll(() => {
  GlobalRegistrator.register()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

describe('repoTrackingViewOf', () => {
  test('marks the fixture project polled when the tweak is on', () => {
    const tracking = repoTrackingViewOf({ polled: true })
    expect(tracking.isPolled('atlas')).toBe(true)
    expect(tracking.isPolled('rs-crm')).toBe(false)
    expect(tracking.noticeOf('atlas')?.repoFullName).toBe(POLLED_REPOS[0]?.repoFullName)
    expect(tracking.noticeOf('rs-crm')).toBeUndefined()
  })

  test('drops every polled repo when the tweak is off', () => {
    const tracking = repoTrackingViewOf({ polled: false })
    expect(tracking.isPolled('atlas')).toBe(false)
    expect(tracking.noticeOf('atlas')).toBeUndefined()
  })
})

describe('PollingNotice', () => {
  test('names the repo and hides itself once dismissed', async () => {
    const repo = POLLED_REPOS[0]
    if (repo === undefined) throw new Error('expected a polled repo fixture')
    const { container, root } = await mount(
      <PollingNotice repoFullName={repo.repoFullName} installUrl={repo.installUrl} />,
    )

    expect(container.textContent).toContain('Polling: up to 5 min for PR updates')
    expect(container.textContent).toContain('Install Atlas GitHub App')
    expect(container.querySelector('aside')?.getAttribute('aria-label')).toBe(
      `Polling for ${repo.repoFullName}`,
    )

    const dismiss = container.querySelector('button')
    if (dismiss === null) throw new Error('expected a dismiss button')
    await act(async () => dismiss.click())

    expect(container.querySelector('aside')).toBeNull()
    await act(async () => root.unmount())
  })
})
