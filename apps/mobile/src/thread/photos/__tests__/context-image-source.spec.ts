import { describe, expect, it } from 'bun:test'

import { contextImagePathOf } from '../context-image-source'

const same = (source: string) =>
  contextImagePathOf({ source, sessionId: 'ses-1', senderSessionId: 'ses-1', captured: false })

describe('contextImagePathOf', () => {
  it('resolves a context dir source to its relative path', () => {
    expect(same('$ATLAS_CONTEXT_DIR/plan.md')).toEqual({
      sessionId: 'ses-1',
      path: 'plan.md',
    })
  })

  it('resolves a flat context source the way the web transcript does', () => {
    expect(same('/atlas/home/context/artifacts/choose.png')).toEqual({
      sessionId: 'ses-1',
      path: 'artifacts/choose.png',
    })
  })

  it('resolves a source under the session context mirror', () => {
    expect(same('/atlas/home/sessions/ses-1/context/artifacts/choose.png')).toEqual({
      sessionId: 'ses-1',
      path: 'artifacts/choose.png',
    })
  })

  it('resolves the exact sandbox alias an older transcript carries', () => {
    expect(same('sandbox:/atlas/home/context/artifacts/choose.png')).toEqual({
      sessionId: 'ses-1',
      path: 'artifacts/choose.png',
    })
    expect(same('sandbox:///atlas/home/context/artifacts/choose.png')).toEqual({
      sessionId: 'ses-1',
      path: 'artifacts/choose.png',
    })
    expect(same('Sandbox:/atlas/home/context/artifacts/choose.png')).toEqual({
      sessionId: 'ses-1',
      path: 'artifacts/choose.png',
    })
  })

  it('leaves a captured reference on the capture rather than the mirror', () => {
    expect(
      contextImagePathOf({
        source: '/atlas/home/context/artifacts/choose.png',
        sessionId: 'ses-1',
        senderSessionId: 'ses-1',
        captured: true,
      }),
    ).toBeUndefined()
  })

  it('leaves an image from another session alone', () => {
    expect(
      contextImagePathOf({
        source: '/atlas/home/context/artifacts/choose.png',
        sessionId: 'ses-1',
        senderSessionId: 'ses-2',
        captured: false,
      }),
    ).toBeUndefined()
  })

  it('leaves a plain relative path alone', () => {
    expect(same('artifacts/choose.png')).toBeUndefined()
  })

  it('resolves nothing without a session', () => {
    expect(
      contextImagePathOf({
        source: '/atlas/home/context/artifacts/choose.png',
        sessionId: undefined,
        senderSessionId: undefined,
        captured: false,
      }),
    ).toBeUndefined()
  })
})
