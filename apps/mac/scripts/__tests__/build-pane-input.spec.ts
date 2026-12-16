import { describe, expect, test } from 'bun:test'

import { buildPaneInput, nodeHeadersDir } from '../build-pane-input'

describe('building the Mac input adapter', () => {
  test('uses the headers installed with Node', () => {
    expect(nodeHeadersDir('/opt/node/bin/node')).toBe('/opt/node/include/node')
  })

  test('does not require the Mac toolchain on Linux', () => {
    expect(() => buildPaneInput({ platform: 'linux', root: '/nonexistent' })).not.toThrow()
  })
})
