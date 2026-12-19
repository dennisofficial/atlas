import { describe, expect, it } from 'bun:test'

import { pathEnvironmentNote } from '@dltech/atlas-tools/file-text'
import { ContextFolderFragment } from '../../runtime/prompt-fragments/context-folder'

describe('session filesystem guidance', () => {
  it('distinguishes shared session paths from thread-private storage', () => {
    expect(pathEnvironmentNote).toContain('sub-agents share one pod')
    expect(pathEnvironmentNote).toContain('$ATLAS_SESSION_DIR is $ATLAS_HOME')
    expect(pathEnvironmentNote).toContain('$ATLAS_CONTEXT_DIR is shared')
    expect(pathEnvironmentNote).toContain('$ATLAS_THREAD_DIR is private')
    expect(pathEnvironmentNote).toContain('reject other variables and a leading ~')
    expect(new ContextFolderFragment().text()).toContain('$ATLAS_CONTEXT_DIR')
  })

  it('does not treat a path in another session as a local file', () => {
    expect(pathEnvironmentNote).toContain('Teammates have separate pods and clones')
    expect(pathEnvironmentNote).toContain('another session is not a local file')
  })
})
