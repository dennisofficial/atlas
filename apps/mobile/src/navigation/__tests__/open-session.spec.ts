import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { openSession, openSessionWhenReady, subscribeSessionRequests } from '../open-session'

const opened: string[] = []
const stops: (() => void)[] = []

const listen = () => {
  const stop = subscribeSessionRequests((id) => opened.push(id))
  stops.push(stop)
  return stop
}

const tick = () => new Promise<void>((done) => setTimeout(done, 5))

const stopAll = () => {
  for (const stop of stops.splice(0)) stop()
}

beforeEach(() => {
  opened.length = 0
})
afterEach(async () => {
  openSession('none')
  stopAll()
  await tick()
})

describe('a session request', () => {
  it('that was held is dropped by a newer one made before it is delivered', async () => {
    openSessionWhenReady('A')
    listen()
    openSession('B')
    await tick()

    expect(opened).toEqual(['B'])
  })

  it('made while a listener is there is dropped by a newer one too', async () => {
    listen()
    openSessionWhenReady('A')
    openSession('B')
    await tick()

    expect(opened).toEqual(['B'])
  })

  it('that was held gives way to a newer held one', async () => {
    openSessionWhenReady('A')
    openSessionWhenReady('B')
    listen()
    await tick()

    expect(opened).toEqual(['B'])
  })

  it('stays held when its listener leaves before it is delivered', async () => {
    openSessionWhenReady('A')
    listen()()
    await tick()
    expect(opened).toEqual([])

    listen()
    await tick()

    expect(opened).toEqual(['A'])
  })

  it('is delivered once when the listener is replaced before that', async () => {
    openSessionWhenReady('A')
    listen()()
    listen()
    await tick()

    expect(opened).toEqual(['A'])
  })
})
