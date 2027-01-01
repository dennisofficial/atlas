import { describe, expect, test } from 'bun:test'

import { cookie } from './sign-in-fixture.js'
import { apply, fileOf, setup } from './sign-in-setup.js'

const CANCELLED = 'The browser action was cancelled'
const RESTORED = `${CANCELLED}. The cookies from before were restored.`
const UNKNOWN = `${CANCELLED}, and a cookie change did not finish, so the state of these cookies is not known. Tell the operator to check these sites.`

const old = cookie({ value: 'old' })
const stale = cookie({ name: 'stale', domain: 'stripe.com', value: 'stale' })
const added = cookie({ name: 'added', domain: 'stripe.com', value: 'added' })
const before = [old, stale]
const signIns = fileOf([cookie(), added])

const sorted = (cookies) => [...cookies].sort((a, b) => a.name.localeCompare(b.name))
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))
const never = () => new Promise(() => undefined)

const holding = ({ command, until }) => {
  const controller = new AbortController()
  let held = false
  const hook = ({ method }) => {
    if (method !== command || held) return undefined
    held = true
    controller.abort()
    return until()
  }
  return { signal: controller.signal, hook }
}

describe('a cookie change that is still running when the apply stops', () => {
  test.each(['Network.setCookies', 'Network.deleteCookies'])(
    'is waited for before the cookies are restored, as %s',
    async (command) => {
      const { signal, hook } = holding({ command, until: () => pause(20) })
      const { run, store } = setup({ cookies: before, faults: { before: hook } })

      const result = await run(apply, { signIns, signal })
      await pause(40)

      expect(result).toEqual({ ok: false, message: RESTORED })
      expect(sorted(store.values())).toEqual(sorted(before))
    },
  )

  test('leaves the state unknown when it does not finish', async () => {
    const { signal, hook } = holding({ command: 'Network.setCookies', until: never })
    const { run, store } = setup({ cookies: before, faults: { before: hook }, rollbackMs: 20 })

    const result = await run(apply, { signIns, signal })

    expect(result).toEqual({ ok: false, message: UNKNOWN })
    expect(store.sent.at(-1)).toBe('Network.setCookies')
  })

  test('leaves the state unknown when a change of the restore does not finish', async () => {
    const controller = new AbortController()
    let writes = 0
    const hook = ({ method }) => {
      if (method !== 'Network.setCookies') return undefined
      writes += 1
      if (writes === 1) controller.abort()
      return writes === 1 ? undefined : never()
    }
    const { run } = setup({ cookies: before, faults: { before: hook }, rollbackMs: 20 })

    const result = await run(apply, { signIns, signal: controller.signal })

    expect(result).toEqual({ ok: false, message: UNKNOWN })
  })
})
