import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { factoryViewFixture } from '../factory-fixtures'
import { buttonIn, mountFactory, press, serveFactory, unmountFactory } from './factory-dom'

const pushed: string[] = []

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: (href: string) => pushed.push(href), replace: () => {} }),
  useParams: () => ({ projectId: 'harbor' }),
}))

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(async () => {
  pushed.length = 0
  await unmountFactory()
})

const mountRoute = async (): Promise<HTMLElement> => {
  const { FactorySettingsRoute } = await import('../factory-settings-route')
  return mountFactory(<FactorySettingsRoute />)
}

describe('FactorySettingsRoute', () => {
  it('shows the settings under the project in the breadcrumb', async () => {
    serveFactory({ 'factory.read': () => factoryViewFixture() })
    const host = await mountRoute()

    expect(host.querySelector('h1')?.textContent).toBe('Factory settings')
    expect(host.querySelectorAll('h1')).toHaveLength(1)
    expect(host.querySelector('a[href="/factory/harbor"]')?.textContent).toBe('Harbor Hosting')
  })

  it('goes back to the project on Cancel', async () => {
    serveFactory({ 'factory.read': () => factoryViewFixture() })
    const host = await mountRoute()

    await press(buttonIn(host, 'Cancel'))

    expect(pushed).toEqual(['/factory/harbor'])
  })
})
