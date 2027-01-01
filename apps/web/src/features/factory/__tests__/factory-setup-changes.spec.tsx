import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, useState } from 'react'

import { FACTORY_CHANGED_ELSEWHERE } from '@dltech/atlas-client/factory'
import { EDataSource, EJobKind, EMergePolicy } from '@dltech/atlas-core'
import type { FactoryView } from '@dltech/atlas-protocol'

import { factoryJobFixture, factoryViewFixture } from '../factory-fixtures'
import {
  buttonIn,
  callsTo,
  enterValue,
  mountFactory,
  press,
  serveFactory,
  settle,
  unmountFactory,
} from './factory-dom'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(unregisterDom)

afterEach(unmountFactory)

const mountLiveSetup = async (
  first: FactoryView,
): Promise<{ host: HTMLElement; arrive: (next: FactoryView) => Promise<void> }> => {
  const { FactorySetup } = await import('../factory-setup')
  let publish: (next: FactoryView) => void = () => {}
  function Live() {
    const [view, setView] = useState(first)
    publish = setView
    return <FactorySetup view={view} onDone={() => {}} onCancel={() => {}} />
  }
  const host = await mountFactory(<Live />)
  const arrive = async (next: FactoryView): Promise<void> => {
    await act(async () => publish(next))
    await settle()
  }
  return { host, arrive }
}

const switchOf = (host: HTMLElement, name: string): HTMLElement => {
  const found = host.querySelector<HTMLElement>(`[role="switch"][aria-label="${name}"]`)
  if (found === null) throw new Error(`no switch for ${name}`)
  return found
}

const limitOf = (host: HTMLElement): HTMLInputElement => {
  const found = host.querySelector<HTMLInputElement>('input[type="number"]')
  if (found === null) throw new Error('no limit field')
  return found
}

const policyOf = (host: HTMLElement): HTMLSelectElement => {
  const found = host.querySelector(`option[value="${EMergePolicy.Manual}"]`)?.closest('select')
  if (!found) throw new Error('no policy field')
  return found
}

const testHealth = factoryJobFixture()
const dependencies = factoryJobFixture({
  kind: EJobKind.Dependencies,
  name: 'Dependencies',
  cron: '0 8 * * *',
})
const billing = factoryJobFixture({
  kind: EJobKind.Custom,
  name: 'Billing checks',
  instructions: 'Check the invoices.',
})

const sentBody = (calls: ReturnType<typeof serveFactory>): unknown =>
  callsTo({ calls, procedure: 'factory.turnOn' })[0]?.body

describe('FactorySetup while another device changes the factory', () => {
  it('shows the newer settings and saves only what the operator changed', async () => {
    const calls = serveFactory({ 'factory.turnOn': () => factoryViewFixture() })
    const { host, arrive } = await mountLiveSetup(factoryViewFixture())

    await press(switchOf(host, 'Dependencies'))
    await arrive(
      factoryViewFixture({
        jobs: [factoryJobFixture({ enabled: false }), dependencies, billing],
        repositories: [{ repo: 'acme/harbor', policy: EMergePolicy.WhenGreen }],
        openWorkLimit: 5,
      }),
    )

    expect(switchOf(host, 'Test health').getAttribute('aria-checked')).toBe('false')
    expect(switchOf(host, 'Dependencies').getAttribute('aria-checked')).toBe('false')
    expect(switchOf(host, 'Billing checks').getAttribute('aria-checked')).toBe('true')
    expect(policyOf(host).value).toBe(EMergePolicy.WhenGreen)
    expect(limitOf(host).value).toBe('5')
    expect(host.textContent).not.toContain(FACTORY_CHANGED_ELSEWHERE)

    await press(buttonIn(host, 'Save changes'))

    expect(sentBody(calls)).toEqual({
      projectId: 'harbor',
      timezone: 'UTC',
      jobs: [{ kind: EJobKind.Dependencies, enabled: false }],
    })
  })

  it('says a choice also changed elsewhere, and keeps what the operator chose', async () => {
    const calls = serveFactory({ 'factory.turnOn': () => factoryViewFixture() })
    const { host, arrive } = await mountLiveSetup(factoryViewFixture())

    await enterValue({ element: limitOf(host), value: '7' })
    await enterValue({ element: policyOf(host), value: EMergePolicy.WhenGreen })
    await arrive(
      factoryViewFixture({
        repositories: [{ repo: 'acme/harbor', policy: EMergePolicy.Manual }],
        openWorkLimit: 9,
        jobs: [testHealth, dependencies],
      }),
    )

    expect(limitOf(host).value).toBe('7')
    expect(policyOf(host).value).toBe(EMergePolicy.WhenGreen)
    const notes = [...host.querySelectorAll('p')].filter(
      (note) => note.textContent === FACTORY_CHANGED_ELSEWHERE,
    )
    expect(notes).toHaveLength(1)

    await press(buttonIn(host, 'Save changes'))

    expect(sentBody(calls)).toMatchObject({
      repositories: [{ repo: 'acme/harbor', policy: EMergePolicy.WhenGreen }],
      openWorkLimit: 7,
      jobs: [],
    })
  })

  it('says it on the job whose schedule both changed', async () => {
    serveFactory({})
    const { host, arrive } = await mountLiveSetup(factoryViewFixture())
    const start = host.querySelector<HTMLInputElement>('[aria-label="Test health start time"]')
    if (start === null) throw new Error('no start time')

    await enterValue({ element: start, value: '09:00' })
    await arrive(
      factoryViewFixture({
        jobs: [factoryJobFixture({ cron: '0 6 * * *' }), dependencies],
      }),
    )

    const row = switchOf(host, 'Test health').closest('li')
    expect(row?.textContent).toContain(FACTORY_CHANGED_ELSEWHERE)
    expect(switchOf(host, 'Dependencies').closest('li')?.textContent).not.toContain(
      FACTORY_CHANGED_ELSEWHERE,
    )
    expect(start.value).toBe('09:00')
  })
})

describe('FactorySetup with a job that lost its data source', () => {
  const database = (enabled: boolean) =>
    factoryJobFixture({ kind: EJobKind.Database, name: 'Database', enabled })
  const viewWith = (enabled: boolean) =>
    factoryViewFixture({
      jobs: [database(enabled)],
      missingSources: [EDataSource.Planetscale],
    })

  it('lets the operator pause it', async () => {
    const calls = serveFactory({ 'factory.turnOn': () => factoryViewFixture() })
    const { host } = await mountLiveSetup(viewWith(true))
    const control = switchOf(host, 'Database')
    expect(control.hasAttribute('data-disabled')).toBe(false)

    await press(control)
    await press(buttonIn(host, 'Save changes'))

    expect(sentBody(calls)).toMatchObject({
      jobs: [{ kind: EJobKind.Database, enabled: false }],
    })
  })

  it('keeps it locked once it is paused', async () => {
    serveFactory({})
    const { host } = await mountLiveSetup(viewWith(false))

    expect(switchOf(host, 'Database').hasAttribute('data-disabled')).toBe(true)
  })
})
