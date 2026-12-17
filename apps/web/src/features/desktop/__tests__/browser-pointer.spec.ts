import { describe, expect, it } from 'bun:test'

import { EBrowserActivityKind } from '../browser-activity'
import {
  EPointerPhase,
  POINTER_DIM_MS,
  POINTER_GLIDE_MS,
  POINTER_HOLD_MS,
  phaseAfter,
  pointerOf,
} from '../browser-pointer'

const ID = 'pane:s1:tab-1'

const at = (x: number, y: number) => ({ x, y })

describe('the Atlas pointer lifecycle', () => {
  it('appears at the first target an action names', () => {
    expect(
      pointerOf(null, { id: ID, kind: EBrowserActivityKind.Move, human: false, ...at(40, 50) }),
    ).toEqual({ id: ID, x: 40, y: 50, pulse: 0, phase: EPointerPhase.Live })
  })

  it('stays hidden when a call starts without a target', () => {
    expect(pointerOf(null, { id: ID, kind: EBrowserActivityKind.Start, human: false })).toBeNull()
  })

  it('keeps its position when a later action names no coordinates', () => {
    const shown = pointerOf(null, {
      id: ID,
      kind: EBrowserActivityKind.Move,
      human: false,
      ...at(40, 50),
    })
    const ended = pointerOf(shown, {
      id: ID,
      kind: EBrowserActivityKind.End,
      human: false,
      callId: 'call1',
    })
    expect(ended).toMatchObject({ x: 40, y: 50, phase: EPointerPhase.Live })
  })

  it('advances a move onto the next target and raises it again', () => {
    const dimmed = pointerOf(
      { id: ID, x: 1, y: 2, pulse: 2, phase: EPointerPhase.Dimmed },
      { id: ID, kind: EBrowserActivityKind.Move, human: false, ...at(60, 70) },
    )
    expect(dimmed).toEqual({ id: ID, x: 60, y: 70, pulse: 0, phase: EPointerPhase.Live })
  })

  it('pulses once per click', () => {
    const first = pointerOf(null, {
      id: ID,
      kind: EBrowserActivityKind.Click,
      human: false,
      ...at(10, 10),
    })
    const second = pointerOf(first, {
      id: ID,
      kind: EBrowserActivityKind.Click,
      human: false,
      ...at(12, 14),
    })
    expect(first?.pulse).toBe(1)
    expect(second?.pulse).toBe(2)
    expect(second?.phase).toBe(EPointerPhase.Live)
  })

  it('hides on a takeover and stays hidden after control returns', () => {
    const shown = pointerOf(null, {
      id: ID,
      kind: EBrowserActivityKind.Move,
      human: false,
      ...at(10, 10),
    })
    const taken = pointerOf(shown, { id: ID, kind: EBrowserActivityKind.Control, human: true })
    expect(taken).toBeNull()
    expect(
      pointerOf(taken, { id: ID, kind: EBrowserActivityKind.Control, human: false }),
    ).toBeNull()
  })

  it('removes the pointer when the person moves it', () => {
    const shown = pointerOf(null, {
      id: ID,
      kind: EBrowserActivityKind.Move,
      human: false,
      ...at(10, 10),
    })
    expect(
      pointerOf(shown, { id: ID, kind: EBrowserActivityKind.Move, human: true, ...at(1, 1) }),
    ).toBeNull()
  })

  it('ignores the end of a call on another tab', () => {
    const shown = pointerOf(null, {
      id: ID,
      kind: EBrowserActivityKind.Move,
      human: false,
      ...at(10, 10),
    })
    expect(
      pointerOf(shown, {
        id: 'pane:s1:tab-2',
        kind: EBrowserActivityKind.End,
        human: false,
      }),
    ).toBe(shown)
  })

  it('dims then leaves after settled input', () => {
    expect(phaseAfter(EPointerPhase.Live)).toBe(EPointerPhase.Dimmed)
    expect(phaseAfter(EPointerPhase.Dimmed)).toBe(EPointerPhase.Leaving)
    expect(phaseAfter(EPointerPhase.Leaving)).toBeNull()
  })

  it('stays on screen long enough to follow, about four seconds after the last action', () => {
    expect(POINTER_DIM_MS + POINTER_HOLD_MS).toBeGreaterThanOrEqual(3500)
    expect(POINTER_GLIDE_MS).toBeGreaterThanOrEqual(300)
  })
})
