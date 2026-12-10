import { describe, expect, it } from 'bun:test'
import { planPods } from '../pod-sweep'
import { planRetiredInstances } from '../pod-sweep-retired'
import { NOW, hoursAgo, listing, retiredListing } from '../pod-sweep.fixture'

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

describe('planRetiredInstances', () => {
  it('keeps a retired instance inside the grace from its retire', () => {
    const plan = planRetiredInstances({
      instances: [
        retiredListing({
          instanceId: 'i-old',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(1),
        }),
      ],
      now: NOW,
    })

    expect(plan).toEqual({ sleep: [], remove: [] })
  })

  it('removes a retired instance once the grace from its retire has passed', () => {
    const plan = planRetiredInstances({
      instances: [
        retiredListing({
          instanceId: 'i-old',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(7),
        }),
      ],
      now: NOW,
    })

    expect(plan.remove).toEqual(['i-old'])
  })

  it('sleeps a running retired instance on this pass and deletes it on a later one', () => {
    const plan = planRetiredInstances({
      instances: [
        retiredListing({
          instanceId: 'i-old',
          sandboxSessionId: 'ses-live',
          running: true,
          retiredAt: hoursAgo(7),
        }),
      ],
      now: NOW,
    })

    expect(plan).toEqual({ sleep: ['i-old'], remove: [] })
  })

  it('treats an unstamped legacy instance as past the grace and deletes it', () => {
    const plan = planRetiredInstances({
      instances: [retiredListing({ instanceId: 'i-legacy', sandboxSessionId: 'ses-live' })],
      now: NOW,
    })

    expect(plan.remove).toEqual(['i-legacy'])
  })

  it('waits the full retire grace even when the pod session is archived long past it', () => {
    const plan = planRetiredInstances({
      instances: [
        retiredListing({
          instanceId: 'i-old',
          sandboxSessionId: 'ses-archived',
          retiredAt: hoursAgo(1),
        }),
      ],
      now: NOW,
    })

    expect(plan).toEqual({ sleep: [], remove: [] })
  })
})
