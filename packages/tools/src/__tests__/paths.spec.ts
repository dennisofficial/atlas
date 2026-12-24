import { describe, expect, it } from 'bun:test'

import { toThreadId } from '@dltech/atlas-core'

import { expandPathEnvironment } from '../file-text'
import { contextDirOf, sessionPathsOf } from '../paths'

describe('the sandbox home the tools fall back to', () => {
  it('lays the session directories out under it', () => {
    expect(sessionPathsOf({ threadId: toThreadId('thread-1') })).toEqual({
      home: '/atlas/home',
      sessionDir: '/atlas/home',
      threadDir: '/atlas/home/threads/thread-1',
      contextDir: '/atlas/home/context',
      imagesDir: '/atlas/home/images',
    })
    expect(contextDirOf()).toBe('/atlas/home/context')
  })

  it('expands $ATLAS_HOME to it when no environment is given', () => {
    expect(expandPathEnvironment({ path: '$ATLAS_HOME/context/notes.md' })).toEqual({
      ok: true,
      path: '/atlas/home/context/notes.md',
    })
  })
})
