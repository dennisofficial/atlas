import { describe, expect, it } from 'bun:test'

import { bashDescription } from '../bash-prose'
import { pathEnvironmentNote } from '../file-text'
import { ContextFolderFragment } from '../../runtime/prompt-fragments/context-folder'

const bashText = (): string =>
  bashDescription({ defaultTimeoutMs: 120_000, maximumTimeoutMs: 600_000 })

const OBSOLETE_TEAMMATE_SHARING = 'shared by the session, its sub-agents and its teammates'

describe('one pod filesystem per session', () => {
  it('tells the bash tool that the session directory is the pod home', () => {
    const description = bashText()

    expect(description).toContain('One session owns one pod and its whole filesystem')
    expect(description).toContain('$ATLAS_SESSION_DIR is $ATLAS_HOME')
    expect(description).toContain('$ATLAS_CONTEXT_DIR is its context child')
  })

  it('tells the file tools the same thing, alongside the thread directory', () => {
    expect(pathEnvironmentNote).toContain(
      'One session owns one pod and its whole filesystem, and $ATLAS_SESSION_DIR is $ATLAS_HOME',
    )
    expect(pathEnvironmentNote).toContain(
      '$ATLAS_THREAD_DIR is the private storage of the calling thread',
    )
  })

  it('puts the context folder inside the session home', () => {
    expect(new ContextFolderFragment().text()).toContain(
      "ATLAS_CONTEXT_DIR is the context folder inside this session's pod home",
    )
  })
})

describe('sub-agents share the session disk', () => {
  it('says so in the bash prose', () => {
    expect(bashText()).toContain(
      'The session and every sub-agent it spawns share that disk and its context folder',
    )
  })

  it('says so in the path note', () => {
    expect(pathEnvironmentNote).toContain(
      'the session and every sub-agent it spawns share that disk',
    )
  })

  it('says so in the context folder fragment', () => {
    const text = new ContextFolderFragment().text()

    expect(text).toContain('It is the shared source of truth for the session and its sub-agents')
    expect(text).toContain('they share that pod and')
  })
})

describe('a teammate owns a separate session disk', () => {
  it('gives the teammate its own pod, clone and context folder', () => {
    for (const text of [bashText(), pathEnvironmentNote]) {
      expect(text).toContain(
        'A teammate runs in its own pod with its own clone and its own context folder',
      )
      expect(text).toContain('the same absolute path in a teammate names a different file')
    }
  })

  it('keeps the teammate context folder separate in the context fragment', () => {
    const text = new ContextFolderFragment().text()

    expect(text).toContain('A teammate has its own context folder')
    expect(text).toContain('does not see this one')
    expect(text).not.toContain('teammates share')
  })

  it('carries no prose that claims a teammate shares these directories', () => {
    for (const text of [bashText(), pathEnvironmentNote, new ContextFolderFragment().text()]) {
      expect(text).not.toContain(OBSOLETE_TEAMMATE_SHARING)
    }
  })
})

describe('the session scratch folder', () => {
  it('names the scratch folder without banning the home directory', () => {
    const description = bashText()

    expect(description).toContain(
      'Create a scratch file with the write tool in $ATLAS_SESSION_DIR/scratch.',
    )
    expect(description).not.toContain('never loose in the Atlas home directory')
  })
})

describe('a pod-local path from another session', () => {
  it('says to report where that file lives instead of claiming it here', () => {
    expect(bashText()).toContain(
      'A screenshot or log that another session or teammate wrote inside its own pod home is not a file',
    )
    expect(pathEnvironmentNote).toContain(
      'A path that another session or teammate wrote inside its own pod home is not readable here',
    )
  })

  it('claims no tool that copies results back', () => {
    for (const text of [bashText(), pathEnvironmentNote]) {
      expect(text).not.toContain('copied back')
      expect(text).not.toContain('copy it here')
    }
  })
})
