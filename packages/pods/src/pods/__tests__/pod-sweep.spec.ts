import { describe, expect, it } from 'bun:test'
import { planPods } from '../pod-sweep'
import { NOW, hoursAgo, listing } from '../pod-sweep.fixture'

describe('planPods', () => {
  it('stops a running pod whose sessions are all archived, and deletes a stopped one', () => {
    const plan = planPods({
      pods: [
        listing({ sandboxSessionId: 'pod-running', running: true }),
        listing({ sandboxSessionId: 'pod-stopped' }),
        listing({ sandboxSessionId: 'pod-live', running: true, createdAt: hoursAgo(1) }),
        listing({ sandboxSessionId: 'pod-fresh', createdAt: hoursAgo(1) }),
      ],
      live: new Set(['pod-live']),
      retirable: new Map([['pod-running', hoursAgo(25)]]),
      now: NOW,
    })

    expect(plan.stop).toEqual(['pod-running'])
    expect(plan.delete).toEqual(['pod-stopped'])
  })

  it('stops a running pod no session row resolves, once its own creation is past the grace', () => {
    const plan = planPods({
      pods: [
        listing({ sandboxSessionId: 'pod-orphan', running: true }),
        listing({ sandboxSessionId: 'pod-orphan-fresh', running: true, createdAt: hoursAgo(1) }),
      ],
      live: new Set(),
      retirable: new Map(),
      now: NOW,
    })

    expect(plan).toEqual({ stop: ['pod-orphan'], delete: [] })
  })

  it('counts the grace from the archive, not from the pod in front of it', () => {
    const plan = planPods({
      pods: [listing({ sandboxSessionId: 'pod-rebuilt', createdAt: hoursAgo(1) })],
      live: new Set(),
      retirable: new Map([['pod-rebuilt', hoursAgo(30)]]),
      now: NOW,
    })

    expect(plan.delete).toEqual(['pod-rebuilt'])
  })

  it('leaves a pod whose archive is still inside the grace', () => {
    const plan = planPods({
      pods: [listing({ sandboxSessionId: 'pod-fresh-archive', running: true })],
      live: new Set(),
      retirable: new Map([['pod-fresh-archive', hoursAgo(1)]]),
      now: NOW,
    })

    expect(plan).toEqual({ stop: [], delete: [] })
  })

  it('waits out the grace before touching a pod created inside it', () => {
    const fresh = listing({ sandboxSessionId: 'pod-fresh', createdAt: NOW.getTime() - 60_000 })

    expect(
      planPods({ pods: [fresh], live: new Set(), retirable: new Map(), now: NOW }).delete,
    ).toEqual([])
    expect(
      planPods({
        pods: [fresh],
        live: new Set(),
        retirable: new Map(),
        now: new Date(NOW.getTime() + 24 * 60 * 60 * 1_000),
      }).delete,
    ).toEqual(['pod-fresh'])
  })
})
