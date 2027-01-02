import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { redirectSystemPath } from '../native-intent'
import { openSession, subscribeSessionRequests } from '../open-session'

const opened: string[] = []
let stop: () => void = () => undefined

const tick = () => new Promise<void>((done) => setTimeout(done, 5))

beforeEach(() => {
  opened.length = 0
  stop = subscribeSessionRequests((id) => opened.push(id))
})
afterEach(async () => {
  openSession('none')
  stop()
  await tick()
})

describe('a link that reaches a running app', () => {
  it('to a session goes the way a push does, and the router stays out of it', async () => {
    expect(redirectSystemPath({ path: 'atlas://sessions/ses_2', initial: false })).toBe('')
    await tick()

    expect(opened).toEqual(['ses_2'])
  })

  it('to anything else is left to the router', async () => {
    for (const path of ['atlas://factory', 'atlas://sessions', 'atlas://sessions/ses_2/file']) {
      expect(redirectSystemPath({ path, initial: false })).toBe(path)
    }
    await tick()

    expect(opened).toEqual([])
  })
})

describe('a link that starts the app', () => {
  it('is left to the router', async () => {
    const path = 'atlas://sessions/ses_2'

    expect(redirectSystemPath({ path, initial: true })).toBe(path)
    await tick()

    expect(opened).toEqual([])
  })
})
