import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'
import { act, useState } from 'react'

import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import {
  buttonIn,
  enterValue,
  mountFactory,
  press,
  settle,
  unmountFactory,
} from '@/features/factory/__tests__/factory-dom'
import { fakeFetch, trpcFailure, trpcOk } from '@/features/threads/data/__tests__/trpc-fake'

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))

const AT = '2027-01-01T10:00:00.000Z'
const AGAIN = '2027-01-01T11:00:00.000Z'

const askedOf = (askedAt: string): BacklogItemSummary => ({
  projectId: 'p1',
  number: 2,
  title: 'Old snapshots',
  routineId: null,
  routineName: null,
  position: 1024,
  state: EBacklogState.NeedsDecision,
  reason: null,
  basis: null,
  sessionId: null,
  holderTitle: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  sessions: { found: null, asked: null, worked: null },
  area: [],
  pullRequest: null,
  decision: {
    question: 'Delete them?',
    options: ['Yes', 'No'],
    recommended: 'Yes',
    why: 'Nothing reads them',
    askedAt,
    askedBy: 's 1',
    answer: null,
  },
  createdAt: AT,
  updatedAt: AT,
  closedAt: null,
})

const accepted = (): Response => trpcOk({ ok: true, item: askedOf(AT), sessionId: null })

const holdReplies = (): (() => void) => {
  const gate = Promise.withResolvers<void>()
  const answered = globalThis.fetch
  globalThis.fetch = Object.assign(
    async (...args: Parameters<typeof fetch>) => {
      const reply = await answered(...args)
      await gate.promise
      return reply
    },
    { preconnect: answered.preconnect },
  )
  return gate.resolve
}

const cards = async () => {
  const { BacklogDecision, EDecisionLook } = await import('../backlog-decision')
  return { BacklogDecision, EDecisionLook }
}

const textareaIn = (host: ParentNode): HTMLTextAreaElement => {
  const textarea = host.querySelector('textarea')
  if (textarea === null) throw new Error('no text field')
  return textarea
}

const radioIn = (host: ParentNode): HTMLElement => {
  const radio = host.querySelector<HTMLElement>('[role="radio"]')
  if (radio === null) throw new Error('no option')
  return radio
}

const submitIn = (host: ParentNode): HTMLButtonElement => {
  const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (submit === null) throw new Error('no submit button')
  return submit
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(unmountFactory)

describe('a backlog answer', () => {
  it('is sent once for clicks that come before the card renders again', async () => {
    const { BacklogDecision, EDecisionLook } = await cards()
    const calls = fakeFetch(accepted)
    const host = await mountFactory(
      <BacklogDecision item={askedOf(AT)} look={EDecisionLook.Buttons} />,
    )
    const release = holdReplies()

    await act(async () => {
      buttonIn(host, 'No').click()
      buttonIn(host, 'Yes (recommended)').click()
    })
    await settle()

    expect(calls.map((call) => call.body)).toMatchObject([{ option: 'No' }])
    expect(buttonIn(host, 'No').disabled).toBe(true)
    release()
    await settle()
  })

  it('closes every card of the question, and the cards that are mounted later', async () => {
    const { BacklogDecision, EDecisionLook } = await cards()
    const calls = fakeFetch(accepted)
    function Pages() {
      const [visit, setVisit] = useState(0)
      return (
        <>
          <button type="button" onClick={() => setVisit(visit + 1)}>
            leave
          </button>
          <section key={`list-${visit}`}>
            <BacklogDecision item={askedOf(AT)} look={EDecisionLook.Buttons} />
          </section>
          <aside key={`sheet-${visit}`}>
            <BacklogDecision item={askedOf(AT)} />
          </aside>
        </>
      )
    }
    const host = await mountFactory(<Pages />)
    const part = (name: string): HTMLElement => {
      const found = host.querySelector<HTMLElement>(name)
      if (found === null) throw new Error(`no ${name}`)
      return found
    }

    await press(radioIn(part('aside')))
    await press(buttonIn(part('section'), 'No'))

    expect(buttonIn(part('section'), 'No').disabled).toBe(true)
    expect(textareaIn(part('aside')).disabled).toBe(true)
    expect(submitIn(part('aside')).disabled).toBe(true)
    expect(submitIn(part('aside')).textContent).toBe('Answered')

    await press(buttonIn(host, 'leave'))
    await press(buttonIn(part('section'), 'Yes (recommended)'))
    await press(radioIn(part('aside')))

    expect(submitIn(part('aside')).disabled).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('in own words is sent once', async () => {
    const { BacklogDecision, EDecisionLook } = await cards()
    const calls = fakeFetch(accepted)
    const host = await mountFactory(
      <BacklogDecision item={askedOf(AT)} look={EDecisionLook.Buttons} />,
    )
    await press(buttonIn(host, 'Other answer'))
    await enterValue({ element: textareaIn(host), value: 'Keep one week' })

    await press(submitIn(host))
    await press(submitIn(host))

    expect(calls.map((call) => call.body)).toMatchObject([{ text: 'Keep one week' }])
    expect(textareaIn(host).disabled).toBe(true)
    expect(submitIn(host).disabled).toBe(true)
  })

  it('from the card look is not sent again', async () => {
    const { BacklogDecision } = await cards()
    const calls = fakeFetch(accepted)
    const host = await mountFactory(<BacklogDecision item={askedOf(AT)} />)
    await press(radioIn(host))

    await press(submitIn(host))
    await press(submitIn(host))

    expect(calls).toHaveLength(1)
  })

  it.each([
    ['the server refuses it', () => trpcOk({ ok: false, message: 'Taken' })],
    ['the request fails', () => trpcFailure({ status: 500, message: 'down' })],
  ])('can be sent again when %s', async (_name, failed) => {
    const { BacklogDecision, EDecisionLook } = await cards()
    const calls = fakeFetch(failed)
    const host = await mountFactory(
      <BacklogDecision item={askedOf(AT)} look={EDecisionLook.Buttons} />,
    )

    await press(buttonIn(host, 'No'))
    expect(buttonIn(host, 'No').disabled).toBe(false)
    await press(buttonIn(host, 'No'))

    expect(calls).toHaveLength(2)
  })

  it('can be given to the same item when it asks again', async () => {
    const { BacklogDecision, EDecisionLook } = await cards()
    const calls = fakeFetch(accepted)
    function AskedTwice() {
      const [askedAt, setAskedAt] = useState(AT)
      return (
        <>
          <button type="button" onClick={() => setAskedAt(AGAIN)}>
            ask again
          </button>
          <BacklogDecision item={askedOf(askedAt)} look={EDecisionLook.Buttons} />
        </>
      )
    }
    const host = await mountFactory(<AskedTwice />)

    await press(buttonIn(host, 'No'))
    await press(buttonIn(host, 'ask again'))
    expect(buttonIn(host, 'No').disabled).toBe(false)
    await press(buttonIn(host, 'No'))

    expect(calls.map((call) => call.body)).toMatchObject([{ askedAt: AT }, { askedAt: AGAIN }])
  })
})
