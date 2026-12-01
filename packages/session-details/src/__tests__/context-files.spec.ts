import { describe, expect, it } from 'bun:test'

import { toEventId, toRunId, toThreadId, type Hash, type RecordEvent } from '@dltech/atlas-core'

import { contextChangesOf, contextTreeOf } from '../context-files'

const eventOf = (seq: number, paths: string[]): RecordEvent => ({
  id: toEventId(`t:${seq}`),
  seq,
  threadId: toThreadId('t'),
  runId: toRunId('r'),
  depth: 0,
  at: '2026-11-23T12:00:00.000Z',
  epoch: 1,
  prevHash: 'a'.repeat(64) as Hash,
  type: 'context-changed',
  paths,
})

describe('contextTreeOf', () => {
  it('lists the files and folders of the requested directory', () => {
    const tree = contextTreeOf({
      files: [{ path: 'plan.md' }, { path: 'sections/01-store.md' }, { path: 'sections/02.md' }],
      directory: '',
    })

    expect(tree).toEqual([
      { name: 'sections', isDirectory: true },
      { name: 'plan.md', isDirectory: false },
    ])
  })

  it('lists one entry per folder however many files it holds', () => {
    const tree = contextTreeOf({
      files: [{ path: 'a/one.md' }, { path: 'a/two/three.md' }],
      directory: '',
    })

    expect(tree).toEqual([{ name: 'a', isDirectory: true }])
  })

  it('narrows to the files under a subdirectory', () => {
    const tree = contextTreeOf({
      files: [{ path: 'plan.md' }, { path: 'sections/01-store.md' }],
      directory: 'sections',
    })

    expect(tree).toEqual([{ name: '01-store.md', isDirectory: false }])
  })

  it('prefers a folder over a file of the same name', () => {
    const tree = contextTreeOf({
      files: [{ path: 'notes' }, { path: 'notes/one.md' }],
      directory: '',
    })

    expect(tree).toEqual([{ name: 'notes', isDirectory: true }])
  })
})

describe('contextChangesOf', () => {
  it('collects the paths of every context change and names the newest seq', () => {
    const change = contextChangesOf([
      eventOf(1, ['plan.md']),
      eventOf(2, ['sections/01.md', 'plan.md']),
      { type: 'user-said', seq: 3 } as unknown as RecordEvent,
      eventOf(4, ['sections/02.md']),
    ])

    expect(change).toEqual({
      seq: 4,
      paths: ['plan.md', 'sections/01.md', 'sections/02.md'],
    })
  })

  it('answers nothing when no context change arrived', () => {
    expect(contextChangesOf([])).toBeUndefined()
  })

  it('needs the retained log when the tail holds no context change', () => {
    const retained = [eventOf(1, ['plan.md'])]

    expect(contextChangesOf(retained.slice(1))).toBeUndefined()
    expect(contextChangesOf(retained)).toEqual({ seq: 1, paths: ['plan.md'] })
  })
})
