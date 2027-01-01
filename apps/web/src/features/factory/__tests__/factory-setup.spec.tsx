import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { EDataSource, EJobKind } from '@dltech/atlas-core'
import type { FactoryView } from '@dltech/atlas-protocol'

import { trpcFailure } from '@/features/threads/data/__tests__/trpc-fake'

import { factoryJobFixture, factoryNewViewFixture, factoryViewFixture } from '../factory-fixtures'
import {
  buttonIn,
  callsTo,
  mountFactory,
  press,
  serveFactory,
  settle,
  unmountFactory,
} from './factory-dom'

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(unmountFactory)

const mountSetup = async (args: {
  view: FactoryView
  onDone?: () => void
}): Promise<HTMLElement> => {
  const { FactorySetup } = await import('../factory-setup')
  return mountFactory(
    <FactorySetup view={args.view} onDone={args.onDone ?? (() => {})} onCancel={() => {}} />,
  )
}

const switchOf = (host: HTMLElement, name: string): HTMLElement => {
  const found = host.querySelector<HTMLElement>(`[role="switch"][aria-label="${name}"]`)
  if (found === null) throw new Error(`no switch for ${name}`)
  return found
}

describe('FactorySetup', () => {
  it('turns the factory on with one call that says whether each job is on', async () => {
    const calls = serveFactory({ 'factory.turnOn': () => factoryViewFixture() })
    const handleDone = mock(() => {})
    const host = await mountSetup({ view: factoryNewViewFixture(), onDone: handleDone })
    expect(host.textContent).toContain('Set up Factory for Harbor Hosting')
    expect(host.textContent).toContain('Jobs · 3 on')

    await press(switchOf(host, 'Simplify'))
    await press(buttonIn(host, 'Turn on factory'))

    const sent = callsTo({ calls, procedure: 'factory.turnOn' })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.body).toMatchObject({
      projectId: 'harbor',
      jobs: [
        { kind: EJobKind.TestHealth, enabled: true },
        { kind: EJobKind.Dependencies, enabled: true },
      ],
    })
    expect(JSON.stringify(sent[0]?.body)).not.toContain('repositories')
    expect(JSON.stringify(sent[0]?.body)).not.toContain('openWorkLimit')
    expect(handleDone).toHaveBeenCalledTimes(1)
  })

  it('gives its phone controls a 44px touch target', async () => {
    serveFactory({})
    const host = await mountSetup({ view: factoryNewViewFixture() })

    const policy = host.querySelector('select')?.parentElement
    expect(policy?.classList.contains('max-md:[&>select]:min-h-11')).toBe(true)
    const limit = host.querySelector('input[type="number"]')
    expect(limit?.classList.contains('max-md:min-h-11')).toBe(true)
  })

  it('names the missing data source and keeps that job off', async () => {
    serveFactory({})
    const host = await mountSetup({
      view: factoryNewViewFixture({ missingSources: [EDataSource.Posthog] }),
    })

    expect(host.textContent).toContain('Needs PostHog')
    const blocked = switchOf(host, 'Production errors')
    expect(blocked.getAttribute('aria-checked')).toBe('false')
    expect(blocked.hasAttribute('data-disabled')).toBe(true)
  })

  it('asks for a repository before the factory can turn on', async () => {
    serveFactory({})
    const host = await mountSetup({ view: factoryNewViewFixture({ repositories: [] }) })

    expect(host.textContent).toContain('Connect one to turn the factory on.')
    const link = host.querySelector('a[href="/projects/harbor/settings/overview"]')
    expect(link?.textContent).toBe('Connect a repository')
    expect(buttonIn(host, 'Turn on factory').disabled).toBe(true)
  })

  it('saves the settings of a running factory that lost its repository', async () => {
    serveFactory({})
    const host = await mountSetup({ view: factoryViewFixture({ repositories: [] }) })

    expect(host.textContent).toContain('Without a repository')
    expect(host.textContent).not.toContain('to turn the factory on')
    expect(buttonIn(host, 'Save changes').disabled).toBe(false)
  })

  it('cannot turn on with every job off', async () => {
    serveFactory({})
    const host = await mountSetup({ view: factoryNewViewFixture() })

    for (const name of ['Test health', 'Simplify', 'Dependencies']) {
      await press(switchOf(host, name))
    }

    expect(host.textContent).toContain('Turn on a job first.')
    expect(buttonIn(host, 'Turn on factory').disabled).toBe(true)
  })

  it('shows why the server refused, and stays open', async () => {
    serveFactory({
      'factory.turnOn': () => trpcFailure({ status: 400, message: 'a custom job needs a name' }),
    })
    const handleDone = mock(() => {})
    const host = await mountSetup({ view: factoryNewViewFixture(), onDone: handleDone })

    await press(buttonIn(host, 'Turn on factory'))
    await settle()

    expect(host.querySelector('[role="alert"]')?.textContent).toContain('needs a name')
    expect(handleDone).toHaveBeenCalledTimes(0)
  })

  it('saves the settings of an enabled factory without moving its schedules', async () => {
    const calls = serveFactory({ 'factory.turnOn': () => factoryViewFixture() })
    const host = await mountSetup({ view: factoryViewFixture() })
    expect(host.querySelector('h1')?.textContent).toBe('Factory settings')

    await press(switchOf(host, 'Dependencies'))
    await press(buttonIn(host, 'Save changes'))

    const body = callsTo({ calls, procedure: 'factory.turnOn' })[0]?.body
    expect(body).toEqual({
      projectId: 'harbor',
      timezone: 'UTC',
      jobs: [{ kind: EJobKind.Dependencies, enabled: false }],
    })
  })

  it('says what stays before it turns the factory off', async () => {
    const calls = serveFactory({ 'factory.turnOff': () => factoryViewFixture() })
    const handleDone = mock(() => {})
    const host = await mountSetup({ view: factoryViewFixture(), onDone: handleDone })

    await press(buttonIn(host, 'Turn off factory'))
    expect(document.body.textContent).toContain('backlogs and KPIs stay')
    expect(callsTo({ calls, procedure: 'factory.turnOff' })).toHaveLength(0)

    await press(buttonIn(document.body, 'Turn off'))

    expect(callsTo({ calls, procedure: 'factory.turnOff' })).toHaveLength(1)
    expect(handleDone).toHaveBeenCalledTimes(1)
  })

  it('names the zone on each job that runs in another one than the heading', async () => {
    serveFactory({})
    const local = factoryJobFixture()
    const away = factoryJobFixture({ kind: EJobKind.Dependencies, name: 'Dependencies' })
    const moved = { ...away, routine: { ...away.routine, timezone: 'Europe/London' } }
    const host = await mountSetup({ view: factoryViewFixture({ jobs: [local, moved] }) })

    expect(switchOf(host, 'Dependencies').closest('li')?.textContent).toContain(
      'Runs on London time',
    )
    expect(switchOf(host, 'Test health').closest('li')?.textContent).not.toContain('Runs on')
    expect(switchOf(host, 'Simplify').closest('li')?.textContent).not.toContain('Runs on')
  })

  it('lists a custom job of the factory with its instructions', async () => {
    serveFactory({})
    const billing = factoryJobFixture({
      kind: EJobKind.Custom,
      name: 'Billing checks',
      instructions: 'Check the invoices.',
    })
    const host = await mountSetup({ view: factoryViewFixture({ jobs: [billing] }) })

    expect(switchOf(host, 'Billing checks').getAttribute('aria-checked')).toBe('true')
    expect(host.textContent).toContain('Check the invoices.')
  })
})
