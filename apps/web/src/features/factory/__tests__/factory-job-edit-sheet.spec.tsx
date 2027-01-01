import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, useState } from 'react'

import { EDataSource, EJobKind } from '@dltech/atlas-core'
import type { FactoryJob } from '@dltech/atlas-protocol'

import { factoryJobFixture } from '../factory-fixtures'
import {
  buttonIn,
  callsTo,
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

const mountSheet = async (args: {
  job: FactoryJob
  missing?: EDataSource
}): Promise<(next: FactoryJob) => Promise<void>> => {
  const { FactoryJobEditSheet } = await import('../factory-job-edit-sheet')
  let publish: (next: FactoryJob) => void = () => {}
  function Live() {
    const [job, setJob] = useState(args.job)
    publish = setJob
    return (
      <FactoryJobEditSheet
        open
        job={job}
        missing={args.missing ?? null}
        onClose={() => {}}
        onRemoved={() => {}}
      />
    )
  }
  await mountFactory(<Live />)
  return async (next) => {
    await act(async () => publish(next))
    await settle()
  }
}

const enabledSwitch = (): HTMLElement => {
  const found = document.body.querySelector<HTMLElement>('[role="switch"]')
  if (found === null) throw new Error('no switch')
  return found
}

const updatesOf = (calls: ReturnType<typeof serveFactory>): unknown[] =>
  callsTo({ calls, procedure: 'routines.update' }).map((call) => call.body)

const database = (enabled: boolean) =>
  factoryJobFixture({ kind: EJobKind.Database, name: 'Database', enabled })

describe('FactoryJobEditSheet', () => {
  it('pauses a job that lost its data source', async () => {
    const calls = serveFactory({ 'routines.update': () => database(false).routine })
    await mountSheet({ job: database(true), missing: EDataSource.Planetscale })
    expect(document.body.textContent).toContain('Needs PlanetScale')
    expect(enabledSwitch().hasAttribute('data-disabled')).toBe(false)

    await press(enabledSwitch())
    await press(buttonIn(document.body, 'Save changes'))

    expect(updatesOf(calls)).toEqual([{ routineId: 'rt-database', enabled: false }])
  })

  it('keeps a paused job off while its data source is missing', async () => {
    serveFactory({})
    await mountSheet({ job: database(false), missing: EDataSource.Planetscale })

    expect(enabledSwitch().hasAttribute('data-disabled')).toBe(true)
  })

  it('saves only what the operator changed after another device changed the job', async () => {
    const calls = serveFactory({ 'routines.update': () => factoryJobFixture().routine })
    const arrive = await mountSheet({ job: factoryJobFixture() })

    await press(enabledSwitch())
    await arrive(factoryJobFixture({ cron: '0 6 * * *', instructions: 'Only the API.' }))
    await press(buttonIn(document.body, 'Save changes'))

    expect(updatesOf(calls)).toEqual([{ routineId: 'rt-test-health', enabled: false }])
  })
})
