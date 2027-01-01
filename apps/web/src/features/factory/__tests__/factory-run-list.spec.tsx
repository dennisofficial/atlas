import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'
import type { FactoryRun, RoutineRunRow } from '@dltech/atlas-protocol'

import { factoryRunFixture } from '../factory-fixtures'
import { mountFactory, press, serveFactory, unmountFactory } from './factory-dom'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(unregisterDom)

afterEach(unmountFactory)

const row: RoutineRunRow = {
  runId: 'run-1',
  scheduledFor: '2027-01-01T07:00:00.000Z',
  at: '2027-01-01T07:02:00.000Z',
  outcome: 'started',
  reason: null,
  sessionId: 's-run',
}

const mountRun = async (lastRun: FactoryRun | null): Promise<HTMLElement> => {
  serveFactory({})
  const { FactoryRunList } = await import('../factory-run-list')
  const host = await mountFactory(
    <FactoryRunList
      lines={[{ run: row, lastRun }]}
      now={Date.parse('2027-01-01T12:00:00.000Z')}
      timeZone="UTC"
    />,
  )
  const toggle = host.querySelector<HTMLElement>('button[aria-expanded]')
  if (toggle === null) throw new Error('no run row')
  await press(toggle)
  return host
}

describe('FactoryRunList', () => {
  it('says only that a run started when nothing says how it ended', async () => {
    const host = await mountRun(null)

    expect(host.querySelector('button[aria-expanded]')?.textContent).toContain('Started')
    expect(host.textContent).not.toContain('Completed')
    expect(host.querySelector('p')).toBeNull()
    expect(host.querySelector('a[href="/sessions/s-run"]')?.textContent).toBe('Open transcript')
  })

  it('names the end state and reason the factory view has for the run', async () => {
    const host = await mountRun(
      factoryRunFixture({ state: ESessionStatus.Failed, reason: 'The registry timed out.' }),
    )

    expect(host.textContent).toContain('Failed')
    expect(host.textContent).toContain('The registry timed out.')
  })
})
