import { ESessionFileLinkKind, type SessionFileLinkTarget } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { sessionFileRootHrefOf } from '../../../details/details-destination'
import { type FileLinkCheckoutRoot, fileLinkPressOf } from '../file-link-press'

const ROOTS: readonly FileLinkCheckoutRoot[] = [
  { id: 'repo-old', path: '/workspace/repo', updatedAt: 10 },
  { id: 'repo-new', path: '/workspace/repo', updatedAt: 20 },
  { id: 'other', path: '/workspace/other', updatedAt: 5 },
]

const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })

type THarness = {
  press: (href: string) => boolean
  opened: SessionFileLinkTarget[]
  failures: (string | undefined)[]
  reads: () => number
}

const harnessOf = (args?: {
  base?: SessionFileLinkTarget | undefined
  readCheckouts?: () => Promise<readonly FileLinkCheckoutRoot[]>
}): THarness => {
  const opened: SessionFileLinkTarget[] = []
  const failures: (string | undefined)[] = []
  let reads = 0
  const press = fileLinkPressOf({
    sessionId: 's1',
    base: args?.base,
    readCheckouts: () => {
      reads += 1
      return args?.readCheckouts === undefined ? Promise.resolve(ROOTS) : args.readCheckouts()
    },
    open: (target) => {
      opened.push(target)
    },
    unavailable: (failure) => {
      failures.push(failure)
    },
  })
  return { press, opened, failures, reads: () => reads }
}

describe('fileLinkPressOf context links', () => {
  it('opens an absolute operator transcript context path without reading checkouts', async () => {
    const harness = harnessOf()
    expect(harness.press('/atlas/home/context/artifacts/shot.png')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Context, path: 'artifacts/shot.png' },
    ])
    expect(harness.reads()).toBe(0)
  })

  it('opens an environment context path without reading checkouts', async () => {
    const harness = harnessOf()
    expect(harness.press('$ATLAS_CONTEXT_DIR/evidence/audit.json')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Context, path: 'evidence/audit.json' },
    ])
    expect(harness.reads()).toBe(0)
  })

  it('resolves a parent link against the open context file without reading checkouts', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Context, path: 'artifacts/report.md' },
    })
    expect(harness.press('../evidence/audit.json')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Context, path: 'evidence/audit.json' },
    ])
    expect(harness.reads()).toBe(0)
  })

  it('keeps the checkout of the open workspace file', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Workspace, checkoutId: 'c1', path: 'src/app.ts' },
    })
    expect(harness.press('./lib/util.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Workspace, checkoutId: 'c1', path: 'src/lib/util.ts' },
    ])
    expect(harness.reads()).toBe(0)
  })

  it('opens an explicit context path from a file even when checkout reads fail', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Workspace, checkoutId: 'c1', path: 'docs/readme.md' },
      readCheckouts: () => Promise.reject(new Error('pod is asleep')),
    })
    expect(harness.press('/atlas/home/context/evidence/audit.json')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Context, path: 'evidence/audit.json' },
    ])
    expect(harness.reads()).toBe(0)
    expect(harness.failures).toEqual([])
  })

  it('decodes a reserved filename character once', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Context, path: 'notes/index.md' },
    })
    expect(harness.press('a%3Fb.md')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([{ kind: ESessionFileLinkKind.Context, path: 'notes/a?b.md' }])
  })
})

describe('fileLinkPressOf workspace links', () => {
  it('opens a relative transcript path in the newest checkout', async () => {
    const harness = harnessOf()
    expect(harness.press('src/app.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Workspace, checkoutId: 'repo-new', path: 'src/app.ts' },
    ])
    expect(harness.reads()).toBe(1)
  })

  it('matches an absolute path to its checkout root', async () => {
    const harness = harnessOf()
    expect(harness.press('/workspace/other/src/app.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Workspace, checkoutId: 'other', path: 'src/app.ts' },
    ])
  })
})

describe('fileLinkPressOf absolute links from an open file', () => {
  it('opens a workspace link from a context file in the checkout it names', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Context, path: 'artifacts/report.md' },
    })
    expect(harness.press('/workspace/repo/src/app.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Workspace, checkoutId: 'repo-new', path: 'src/app.ts' },
    ])
    expect(harness.reads()).toBe(1)
  })

  it('opens a workspace link from another checkout file in the checkout it names', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Workspace, checkoutId: 'repo-old', path: 'src/app.ts' },
    })
    expect(harness.press('/workspace/other/src/app.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Workspace, checkoutId: 'other', path: 'src/app.ts' },
    ])
    expect(harness.reads()).toBe(1)
  })

  it('counts an encoded separator as the root, not the filename', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Context, path: 'artifacts/report.md' },
    })
    expect(harness.press('%2Fworkspace%2Frepo%2Fsrc%2Fapp.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Workspace, checkoutId: 'repo-new', path: 'src/app.ts' },
    ])
    expect(harness.reads()).toBe(1)
  })

  it('keeps the scope root of an absolute link that matches no checkout', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Context, path: 'artifacts/report.md' },
    })
    expect(harness.press('/evidence/audit.json')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([
      { kind: ESessionFileLinkKind.Context, path: 'evidence/audit.json' },
    ])
    expect(harness.reads()).toBe(1)
  })
})

describe('fileLinkPressOf failures', () => {
  it('reports a failed checkout read instead of opening a browser', async () => {
    const harness = harnessOf({ readCheckouts: () => Promise.reject(new Error('offline')) })
    expect(harness.press('src/app.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([])
    expect(harness.failures).toEqual(['offline'])
  })

  it('reports a path that matches no checkout', async () => {
    const harness = harnessOf({ readCheckouts: () => Promise.resolve([]) })
    expect(harness.press('src/app.ts')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([])
    expect(harness.failures).toHaveLength(1)
  })

  it('reports a link that escapes the open file directory without reading checkouts', async () => {
    const harness = harnessOf({
      base: { kind: ESessionFileLinkKind.Context, path: 'a/b.md' },
    })
    expect(harness.press('../../etc/passwd')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([])
    expect(harness.failures).toHaveLength(1)
    expect(harness.reads()).toBe(0)
  })

  it('reports a malformed encoded path', async () => {
    const harness = harnessOf()
    expect(harness.press('notes/%E0%A4%A.md')).toBe(true)
    await settle()
    expect(harness.opened).toEqual([])
    expect(harness.failures).toHaveLength(1)
  })
})

describe('fileLinkPressOf external links', () => {
  it('leaves an external link to the operating system', async () => {
    const harness = harnessOf()
    expect(harness.press('https://example.com/shot.png')).toBe(false)
    expect(harness.press('mailto:ops@byatlas.io')).toBe(false)
    expect(harness.press('tel:+15550100')).toBe(false)
    await settle()
    expect(harness.opened).toEqual([])
    expect(harness.reads()).toBe(0)
  })
})

describe('fileLinkPressOf route mapping', () => {
  it('maps an opened workspace target onto the root file route', async () => {
    const harness = harnessOf()
    harness.press('src/app.ts')
    await settle()
    const [target] = harness.opened
    expect(
      target === undefined ? undefined : sessionFileRootHrefOf({ sessionId: 's1', target }),
    ).toEqual({
      pathname: '/session-file',
      params: { id: 's1', title: 'app.ts', path: 'src/app.ts', checkoutId: 'repo-new' },
    })
  })
})
