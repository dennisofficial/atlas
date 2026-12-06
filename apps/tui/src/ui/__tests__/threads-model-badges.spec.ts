import { describe, expect, it } from 'bun:test'

import { ECloudSandboxState } from '../thread-badges'
import {
  moveSelection,
  selectedThread,
  visibleChips,
  withChips,
  withSandboxStates,
} from '../threads-model'
import { opened } from './threads-model-fixtures'

describe('the sandbox states that land after the rows', () => {
  it('attaches a state to the thread it belongs to', () => {
    const state = withSandboxStates({
      state: opened(),
      states: new Map([['thread-b', ECloudSandboxState.Parked]]),
    })

    expect(state.rows.find((row) => row.threadId === 'thread-b')?.sandbox).toBe(
      ECloudSandboxState.Parked,
    )
    expect(state.rows.find((row) => row.threadId === 'thread-a')?.sandbox).toBeUndefined()
  })

  it('leaves the selection where it was, because no row came or went', () => {
    const moved = moveSelection({ state: opened(), delta: 1 })
    const stated = withSandboxStates({
      state: moved,
      states: new Map([['thread-a', ECloudSandboxState.Running]]),
    })

    expect(selectedThread(stated)?.threadId).toBe('thread-c')
  })

  it('does nothing when no sandbox answered', () => {
    const state = opened()

    expect(withSandboxStates({ state, states: new Map() })).toBe(state)
  })
})

describe('the pull request chips that land after the rows', () => {
  const CHIP = { label: '#401', ground: '#000', ink: '#fff' }

  it('attaches chips to the thread they belong to', () => {
    const state = withChips({ state: opened(), chips: new Map([['thread-b', [CHIP]]]) })

    expect(state.rows.find((row) => row.threadId === 'thread-b')?.chips).toEqual([CHIP])
    expect(state.rows.find((row) => row.threadId === 'thread-a')?.chips).toBeUndefined()
  })

  it('leaves the selection where it was, because no row came or went', () => {
    const moved = moveSelection({ state: opened(), delta: 1 })
    const chipped = withChips({ state: moved, chips: new Map([['thread-a', [CHIP]]]) })

    expect(selectedThread(chipped)?.threadId).toBe('thread-c')
  })

  it('does nothing when no badge answered', () => {
    const state = opened()

    expect(withChips({ state, chips: new Map() })).toBe(state)
  })
})

describe('how many chips a row can hold', () => {
  const chips = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      label: `#${401 + index}`,
      ground: '#000',
      ink: '#fff',
    }))

  it('shows them all when they fit', () => {
    const { shown, overflow } = visibleChips({ chips: chips(3), cells: 30 })

    expect(shown.map((chip) => chip.label)).toEqual(['#401', '#402', '#403'])
    expect(overflow).toBe(0)
  })

  it('counts what the width denied rather than clipping mid-chip', () => {
    // Each chip is its label plus a cell of padding either side: '#401' is 6, gaps are 2.
    const { shown, overflow } = visibleChips({ chips: chips(3), cells: 16 })

    expect(shown.map((chip) => chip.label)).toEqual(['#401'])
    expect(overflow).toBe(2)
  })

  it('shows only the counter when even one chip would not fit beside it', () => {
    const { shown, overflow } = visibleChips({ chips: chips(4), cells: 6 })

    expect(shown).toEqual([])
    expect(overflow).toBe(4)
  })
})
