import { describe, expect, it } from 'bun:test'
import { EPrEventKind } from './github-realtime.types'
import { transitionsOf, type PrTransitionSnapshot } from './github-pr-event-transitions'

const running: PrTransitionSnapshot = {
  state: 'open',
  headSha: 'abc',
  checksRunning: 10,
  checksPassed: 0,
  checksFailed: 0,
  checksIgnored: 0,
  mergeable: null,
}
const settled: PrTransitionSnapshot = { ...running, checksRunning: 0, checksPassed: 10 }
const withoutChecks: PrTransitionSnapshot = { ...running, checksRunning: 0 }

const eventsBetween = (args: { prior: PrTransitionSnapshot; next: PrTransitionSnapshot }) =>
  transitionsOf({ ...args, url: 'https://x', repoFullName: 'compai/app', prNumber: 42 })

const conflict = {
  kind: EPrEventKind.Mergeability,
  payload: { url: 'https://x', headSha: 'abc', mergeable: false },
  dedupeKey: 'compai/app:42:abc:mergeability:false',
}

describe('transitionsOf', () => {
  it('leaves every CI verdict to the head ledger', () => {
    const failed = { ...settled, checksPassed: 9, checksFailed: 1 }
    const nexts = [settled, failed, { ...running, checksFailed: 1 }, { ...settled, headSha: 'def' }]
    for (const next of nexts) {
      expect(eventsBetween({ prior: running, next })).toEqual([])
    }
  })

  it('sends a conflict straight away, even while checks are still running', () => {
    const next = { ...running, checksRunning: 5, checksPassed: 5, mergeable: false }
    expect(eventsBetween({ prior: running, next })).toEqual([conflict])
  })

  it('sends a conflict that appears as the checks settle', () => {
    const next = { ...settled, mergeable: false }
    expect(eventsBetween({ prior: running, next })).toEqual([conflict])
  })

  it('leaves a pull request that turned mergeable to the settled verdict that carries it', () => {
    const next = { ...settled, mergeable: true }
    expect(eventsBetween({ prior: running, next })).toEqual([])
    expect(eventsBetween({ prior: settled, next })).toEqual([])
  })

  it('counts skipped checks as checks when a pull request turns mergeable', () => {
    const next = { ...withoutChecks, checksIgnored: 2, mergeable: true }
    expect(eventsBetween({ prior: running, next })).toEqual([])
  })

  it('announces mergeable immediately when the pull request has no checks at all', () => {
    const next = { ...withoutChecks, mergeable: true }
    expect(eventsBetween({ prior: withoutChecks, next })).toEqual([
      {
        kind: EPrEventKind.Mergeability,
        payload: { url: 'https://x', headSha: 'abc', mergeable: true },
        dedupeKey: 'compai/app:42:abc:mergeability:true',
      },
    ])
  })

  it('says nothing when mergeability becomes unknown', () => {
    const prior = { ...withoutChecks, mergeable: true }
    expect(eventsBetween({ prior, next: withoutChecks })).toEqual([])
  })

  it('does not repeat a conflict that was already there', () => {
    const prior = { ...running, mergeable: false }
    expect(eventsBetween({ prior, next: { ...settled, mergeable: false } })).toEqual([])
  })

  it('announces a pull request that merges or closes, and not one that reopens', () => {
    for (const state of ['merged', 'closed'] as const) {
      expect(eventsBetween({ prior: settled, next: { ...settled, state } })).toEqual([
        {
          kind: EPrEventKind.State,
          payload: { url: 'https://x', headSha: 'abc', state },
          dedupeKey: `compai/app:42:abc:state:${state}`,
        },
      ])
    }
    expect(eventsBetween({ prior: { ...settled, state: 'closed' }, next: settled })).toEqual([])
  })

  it('says nothing on a steady re-read of a merged pull request', () => {
    const merged = { ...settled, state: 'merged' }
    expect(eventsBetween({ prior: merged, next: merged })).toEqual([])
  })
})
