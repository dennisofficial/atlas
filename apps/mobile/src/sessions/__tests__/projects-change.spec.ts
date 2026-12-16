import { describe, expect, it } from 'bun:test'

import { notifyProjectsChanged, subscribeProjectsChanged } from '../projects-change'

describe('projects-change', () => {
  it('calls every subscriber until each one unsubscribes', () => {
    const calls: string[] = []
    const stopFirst = subscribeProjectsChanged(() => calls.push('first'))
    const stopSecond = subscribeProjectsChanged(() => calls.push('second'))

    notifyProjectsChanged()
    expect(calls).toEqual(['first', 'second'])

    stopFirst()
    notifyProjectsChanged()
    expect(calls).toEqual(['first', 'second', 'second'])

    stopSecond()
    notifyProjectsChanged()
    expect(calls).toEqual(['first', 'second', 'second'])
  })

  it('survives a subscriber that unsubscribes itself while notifying', () => {
    const calls: string[] = []
    const stop = subscribeProjectsChanged(() => {
      calls.push('self')
      stop()
    })
    const after = subscribeProjectsChanged(() => calls.push('after'))

    notifyProjectsChanged()
    notifyProjectsChanged()
    expect(calls).toEqual(['self', 'after', 'after'])

    stop()
    after()
  })
})
