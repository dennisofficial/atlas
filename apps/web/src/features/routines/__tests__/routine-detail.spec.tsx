import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { EKpiBetter } from '@dltech/atlas-core'

import { factoryJobFixture } from '@/features/factory/factory-fixtures'
import {
  mountFactory,
  serveFactory,
  unmountFactory,
} from '@/features/factory/__tests__/factory-dom'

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

const routine = {
  ...factoryJobFixture({
    kpis: [
      {
        key: 'flaky',
        label: 'Flaky tests',
        unit: '',
        better: EKpiBetter.Lower,
        target: null,
        points: [{ at: '2027-01-01T07:00:00.000Z', value: 4 }],
      },
    ],
  }).routine,
  prompt: 'Sweep the flaky tests.',
}

const mountDetail = async (): Promise<HTMLElement> => {
  serveFactory({
    'projects.list': () => [{ id: 'harbor', name: 'Harbor Hosting' }],
    'routines.runs': () => ({ runs: [] }),
    'models.list': () => ({ providers: [] }),
    'accounts.list': () => [],
  })
  const { RoutineDetail } = await import('../routine-detail')
  return mountFactory(<RoutineDetail routine={routine} />)
}

describe('RoutineDetail', () => {
  it('names the project instead of showing its id', async () => {
    const host = await mountDetail()

    expect(host.querySelector('header')?.textContent).toContain('Harbor Hosting')
    const fact = [...host.querySelectorAll('dt')].find((term) => term.textContent === 'Project')
    expect(fact?.nextElementSibling?.textContent).toBe('Harbor Hosting')
  })

  it('shows the KPIs above the prompt', async () => {
    const host = await mountDetail()
    const text = host.textContent ?? ''

    expect(text).toContain('Flaky tests')
    expect(text.indexOf('Flaky tests')).toBeLessThan(text.indexOf('Sweep the flaky tests.'))
  })
})
