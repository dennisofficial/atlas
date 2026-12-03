import { describe, expect, it } from 'bun:test'

import { EClientRequest, RemoteRequestFailed } from '@dltech/atlas-client/channel'

import { isSearchUnsupported } from '../file-search-source'

describe('isSearchUnsupported', () => {
  it('recognises an older serve refusing the op', () => {
    const failure = new RemoteRequestFailed({
      op: EClientRequest.SearchWorkspaceFiles,
      data: { message: 'unknown request op: search-workspace-files' },
    })
    expect(isSearchUnsupported(failure)).toBe(true)
    expect(isSearchUnsupported(new Error('boom'))).toBe(false)
  })
})
