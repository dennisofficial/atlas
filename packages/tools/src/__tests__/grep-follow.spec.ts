import { describe, expect, it } from 'bun:test'

import { LocalFileSystemPort } from './support-filesystem'
import { LocalProcessPort } from './support-process'
import { GrepTool } from '../grep'
import { ripgrepSearcher } from '../grep-search'

const searcherWith = (followSymlinks: boolean) =>
  ripgrepSearcher({
    pattern: '-L',
    searchPath: '/work',
    glob: undefined,
    caseInsensitive: false,
    context: undefined,
    binary: 'rg',
    followSymlinks,
  })

describe('ripgrep symlink following', () => {
  it('passes --follow when links are followed', () => {
    expect(searcherWith(true).command).toContain('--follow')
  })

  it('leaves --follow out and keeps a pattern that looks like a flag', () => {
    const { command } = searcherWith(false)

    expect(command).not.toContain('--follow')
    expect(command.slice(-3)).toEqual(['--regexp', '-L', '/work'])
  })

  it('states the link behaviour in the tool description', () => {
    const files = new LocalFileSystemPort()
    const processes = new LocalProcessPort()

    expect(new GrepTool(processes, files).description).toContain('Symbolic links are followed.')
    expect(
      new GrepTool(processes, files, undefined, { followSymlinks: false }).description,
    ).toContain('Symbolic links are not followed.')
  })
})
