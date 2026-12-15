import { describe, expect, it } from 'bun:test'

import { captureSourceOf, ECaptureKind } from '..'

const BASE = '/atlas/home'

const sourceOf = (args: { destination: string; kind?: ECaptureKind; base?: string }) =>
  captureSourceOf({
    kind: args.kind ?? ECaptureKind.Image,
    destination: args.destination,
    ordinal: 0,
    ...(args.base === undefined ? {} : { baseDirectory: args.base }),
  })

describe('captureSourceOf', () => {
  it('resolves a relative destination under the recording base directory', () => {
    expect(sourceOf({ destination: './shots/a.png', base: BASE })).toEqual({
      kind: ECaptureKind.Image,
      destination: './shots/a.png',
      path: '/atlas/home/shots/a.png',
      ordinal: 0,
    })
  })

  it('keeps the fragment out of the disk path and in the destination', () => {
    const capture = sourceOf({ destination: 'docs/plan.md#step-2', kind: ECaptureKind.File })
    expect(capture?.path).toBe('docs/plan.md')
    expect(capture?.destination).toBe('docs/plan.md#step-2')
    expect(capture?.fragment).toBe('step-2')
  })

  it('resolves absolute, percent-encoded, escaped and angle destinations', () => {
    expect(sourceOf({ destination: '/atlas/x/a%20b.png', base: BASE })?.path).toBe(
      '/atlas/x/a b.png',
    )
    expect(
      sourceOf({ destination: '<my file.md>', kind: ECaptureKind.File, base: BASE })?.path,
    ).toBe('/atlas/home/my file.md')
    expect(sourceOf({ destination: 'a(1).png', base: BASE })?.path).toBe('/atlas/home/a(1).png')
  })

  it('keeps file url identity and resolves its filesystem path', () => {
    const capture = sourceOf({ destination: 'file:///atlas/x/a.png', base: BASE })
    expect(capture?.destination).toBe('file:///atlas/x/a.png')
    expect(capture?.path).toBe('/atlas/x/a.png')
  })

  it('keeps variable paths for the host to resolve', () => {
    const capture = sourceOf({
      destination: '${ATLAS_THREAD_DIR}/shot.png',
      base: BASE,
    })
    expect(capture?.path).toBe('${ATLAS_THREAD_DIR}/shot.png')
    expect(
      sourceOf({ destination: '$ATLAS_CONTEXT_DIR/report.md', kind: ECaptureKind.File })?.path,
    ).toBe('$ATLAS_CONTEXT_DIR/report.md')
  })

  it('accepts remote and data images but never remote file links', () => {
    expect(sourceOf({ destination: 'https://example.com/a.png' })).toEqual({
      kind: ECaptureKind.Image,
      destination: 'https://example.com/a.png',
      url: 'https://example.com/a.png',
      ordinal: 0,
    })
    expect(sourceOf({ destination: 'data:image/png;base64,AAA' })?.url).toBe(
      'data:image/png;base64,AAA',
    )
    expect(
      sourceOf({ destination: 'https://example.com/report.md', kind: ECaptureKind.File }),
    ).toBeUndefined()
  })

  it('refuses schemes that are not a local file', () => {
    expect(sourceOf({ destination: 'ftp://host/a.md', kind: ECaptureKind.File })).toBeUndefined()
    expect(sourceOf({ destination: 'smb://host/b.md', kind: ECaptureKind.File })).toBeUndefined()
    expect(sourceOf({ destination: 'custom:thing', kind: ECaptureKind.File })).toBeUndefined()
    expect(sourceOf({ destination: '#section', kind: ECaptureKind.File })).toBeUndefined()
  })

  it('reads a sandbox alias as an absolute local path and keeps the destination', () => {
    for (const destination of [
      'sandbox:/atlas/x/a.png',
      'sandbox:///atlas/x/a.png',
      'Sandbox:/atlas/x/a.png',
      'SANDBOX:///atlas/x/a.png',
    ]) {
      const capture = sourceOf({ destination, base: BASE })
      expect(capture?.destination).toBe(destination)
      expect(capture?.path).toBe('/atlas/x/a.png')
    }
  })

  it('decodes a sandbox alias path and keeps its fragment', () => {
    const capture = sourceOf({ destination: 'sandbox:/atlas/x/a%20b.png#top', base: BASE })
    expect(capture?.path).toBe('/atlas/x/a b.png')
    expect(capture?.fragment).toBe('top')
  })

  it('refuses a relative or authority sandbox alias', () => {
    expect(sourceOf({ destination: 'sandbox:relative/a.png' })).toBeUndefined()
    expect(sourceOf({ destination: 'sandbox://host/a.png' })).toBeUndefined()
    expect(sourceOf({ destination: 'sandbox:', kind: ECaptureKind.File })).toBeUndefined()
  })
})
