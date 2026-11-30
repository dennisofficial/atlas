import { describe, expect, it } from 'bun:test'

import { accessFilesNoticeOf } from '../access-files-notice'
import { EProjectFileState } from '../project-files'

describe('accessFilesNoticeOf', () => {
  it('only says the files are rewritten when every file was written', () => {
    const notice = accessFilesNoticeOf([
      { path: 'apps/api/.env.keys', state: EProjectFileState.Written },
      { path: '~/notes.md', state: EProjectFileState.Written },
    ])

    expect(notice).toBe(
      'Atlas writes the Cloud files to the sandbox again at the start of the next turn after the operator changes them, so a change you make to them in the sandbox is lost then.',
    )
  })

  it('still says the files are rewritten before the first mount reports', () => {
    expect(accessFilesNoticeOf([])).toContain('again at the start of the next turn')
  })

  it('tells the model a tracked file was left alone', () => {
    const notice = accessFilesNoticeOf([
      { path: 'README.md', state: EProjectFileState.SkippedTracked },
    ])

    expect(notice).toContain('because git tracks them: README.md')
  })

  it('carries the reason a file could not be written', () => {
    const notice = accessFilesNoticeOf([
      { path: 'a.txt', state: EProjectFileState.Failed, reason: 'the path leaves its folder' },
    ])

    expect(notice).toContain(
      'Atlas could not write these files: a.txt — the path leaves its folder.',
    )
  })

  it('warns about files git shows as untracked', () => {
    const notice = accessFilesNoticeOf([
      { path: '.env.keys', state: EProjectFileState.WrittenNotExcluded, reason: 'git failed' },
    ])

    expect(notice).toContain('could not add them to .git/info/exclude')
    expect(notice).toContain('.env.keys — git failed')
  })
})
