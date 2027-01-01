import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'
import { act, useState } from 'react'

import { CHANGED_ELSEWHERE } from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'

import { factoryJobFixture } from '@/features/factory/factory-fixtures'
import {
  buttonIn,
  callsTo,
  enterValue,
  mountFactory,
  press,
  serveFactory,
  settle,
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

const routineOf = (patch: Partial<Routine> = {}): Routine => ({
  ...factoryJobFixture().routine,
  routineId: 'rt-1',
  name: 'Morning triage',
  prompt: 'Summarise the changes.',
  cron: '0 7 * * 1-5',
  timezone: 'Europe/London',
  jobKind: null,
  ...patch,
})

let closed = 0

const mountSheet = async (routine: Routine): Promise<(next: Routine) => Promise<void>> => {
  const { RoutineCreateSheet } = await import('../routine-create-sheet')
  let publish: (next: Routine) => void = () => {}
  closed = 0
  function Live() {
    const [current, setCurrent] = useState(routine)
    publish = setCurrent
    return (
      <RoutineCreateSheet
        open
        routine={current}
        onOpenChange={(open) => {
          if (!open) closed += 1
        }}
      />
    )
  }
  await mountFactory(<Live />)
  return async (next) => {
    await act(async () => publish(next))
    await settle()
  }
}

const serve = () =>
  serveFactory({
    'projects.list': () => [{ id: 'harbor', name: 'Harbor Hosting' }],
    'models.list': () => ({ providers: [] }),
    'routines.update': () => routineOf(),
  })

const updatesOf = (calls: ReturnType<typeof serveFactory>): unknown[] =>
  callsTo({ calls, procedure: 'routines.update' }).map((call) => call.body)

const nameField = (): HTMLInputElement => {
  const found = document.body.querySelector<HTMLInputElement>('#routine-name')
  if (found === null) throw new Error('no name field')
  return found
}

const promptField = (): HTMLTextAreaElement => {
  const found = document.body.querySelector<HTMLTextAreaElement>('#routine-prompt')
  if (found === null) throw new Error('no prompt field')
  return found
}

const runSwitch = (): HTMLElement => {
  const found = document.body.querySelector<HTMLElement>('[aria-label="Run on schedule"]')
  if (found === null) throw new Error('no run switch')
  return found
}

const save = () => press(buttonIn(document.body, 'Save routine'))

describe('editing a routine', () => {
  it('sends only the pause for a pause', async () => {
    const calls = serve()
    await mountSheet(routineOf())

    await press(runSwitch())
    await save()

    expect(updatesOf(calls)).toEqual([{ routineId: 'rt-1', enabled: false }])
  })

  it('sends nothing and closes when nothing changed', async () => {
    const calls = serve()
    await mountSheet(routineOf())

    await save()

    expect(updatesOf(calls)).toEqual([])
    expect(closed).toBe(1)
  })

  it('keeps what changed elsewhere in the fields the operator left alone', async () => {
    const calls = serve()
    const arrive = await mountSheet(routineOf())

    await enterValue({ element: nameField(), value: 'Nightly triage' })
    await arrive(routineOf({ prompt: 'Only the API.', cron: '0 6 * * *' }))

    expect(promptField().value).toBe('Only the API.')
    expect(document.body.textContent).not.toContain(CHANGED_ELSEWHERE)

    await save()

    expect(updatesOf(calls)).toEqual([{ routineId: 'rt-1', name: 'Nightly triage' }])
  })

  it('keeps a field both sides changed, and says so', async () => {
    const calls = serve()
    const arrive = await mountSheet(routineOf())

    await enterValue({ element: promptField(), value: 'Check twice.' })
    await arrive(routineOf({ prompt: 'Only the API.' }))

    expect(promptField().value).toBe('Check twice.')
    expect(document.body.textContent).toContain(CHANGED_ELSEWHERE)

    await save()

    expect(updatesOf(calls)).toEqual([{ routineId: 'rt-1', prompt: 'Check twice.' }])
  })
})
