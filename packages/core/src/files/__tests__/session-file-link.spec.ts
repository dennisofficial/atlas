import { describe, expect, it } from 'bun:test'

import {
  contextPathOf,
  ESessionFileLinkKind,
  type SessionFileLinkTarget,
  sessionFileLinkTargetOf,
} from '../session-file-link'

const OPTIONS = [
  { id: 'co-1', path: '/work/atlas' },
  { id: 'co-2', path: '/work/atlas/packages/core' },
] as const

const CONTEXT_BASE: SessionFileLinkTarget = {
  kind: ESessionFileLinkKind.Context,
  path: 'sections/01.md',
}

const WORKSPACE_BASE: SessionFileLinkTarget = {
  kind: ESessionFileLinkKind.Workspace,
  checkoutId: 'co-2',
  path: 'src/a.ts',
}

const targetOf = (args: {
  href: string
  base?: SessionFileLinkTarget
  selectedId?: string | undefined
}): SessionFileLinkTarget | undefined =>
  sessionFileLinkTargetOf({
    href: args.href,
    sessionId: 'ses-1',
    options: OPTIONS,
    selectedId: 'selectedId' in args ? args.selectedId : 'co-1',
    ...(args.base === undefined ? {} : { base: args.base }),
  })

describe('sessionFileLinkTargetOf', () => {
  it('opens the operator screenshot path in the context viewer', () => {
    expect(targetOf({ href: '/atlas/home/context/artifacts/shot-desktop.png' })).toEqual({
      kind: ESessionFileLinkKind.Context,
      path: 'artifacts/shot-desktop.png',
    })
  })

  it('reads the context env prefixes and the old pod path of this session', () => {
    for (const href of [
      '$ATLAS_CONTEXT_DIR/sections/01.md',
      '${ATLAS_CONTEXT_DIR}/sections/01.md',
      '/atlas/home/sessions/ses-1/context/sections/01.md',
    ])
      expect(targetOf({ href })).toEqual({
        kind: ESessionFileLinkKind.Context,
        path: 'sections/01.md',
      })
  })

  it('decodes a path and strips its query and hash', () => {
    expect(targetOf({ href: '/atlas/home/context/artifacts/diff%20shot.png?raw=1#top' })).toEqual({
      kind: ESessionFileLinkKind.Context,
      path: 'artifacts/diff shot.png',
    })
  })

  it('lets the longest checkout root win an absolute path', () => {
    expect(targetOf({ href: '/work/atlas/src/app.ts' })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-1',
      path: 'src/app.ts',
    })
    expect(targetOf({ href: '/work/atlas/packages/core/src/a.ts' })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-2',
      path: 'src/a.ts',
    })
  })

  it('roots a relative path in the selected checkout and normalizes it', () => {
    expect(targetOf({ href: 'src/app.ts' })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-1',
      path: 'src/app.ts',
    })
    expect(targetOf({ href: './src/../lib/a.ts' })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-1',
      path: 'lib/a.ts',
    })
    expect(targetOf({ href: 'src/app.ts', selectedId: undefined })).toBeUndefined()
  })

  it('keeps an external link, a fragment and a host link out of the viewer', () => {
    for (const href of ['', '#anchor', '//example.com/a.md', 'https://example.com/a.md']) {
      expect(targetOf({ href })).toBeUndefined()
    }
    expect(targetOf({ href: 'mailto:dennis@example.com' })).toBeUndefined()
  })

  it('refuses an unknown absolute path and an escape from the root', () => {
    expect(targetOf({ href: '/etc/passwd' })).toBeUndefined()
    expect(targetOf({ href: '/atlas/home/uploads/shot.png' })).toBeUndefined()
    expect(targetOf({ href: '../secret' })).toBeUndefined()
    expect(targetOf({ href: '$ATLAS_CONTEXT_DIR/../secret' })).toBeUndefined()
    expect(targetOf({ href: '/work/atlas/../../etc/passwd' })).toBeUndefined()
    expect(targetOf({ href: 'artifacts/%E0%A4%A.png' })).toBeUndefined()
  })

  it('prefers the context folder over a checkout that would also match', () => {
    const inside = [{ id: 'co-3', path: '/atlas/home' }]
    expect(
      sessionFileLinkTargetOf({
        href: '/atlas/home/context/plan.md',
        sessionId: 'ses-1',
        options: inside,
        selectedId: 'co-3',
      }),
    ).toEqual({ kind: ESessionFileLinkKind.Context, path: 'plan.md' })
  })

  it('keeps literal encoded characters in a context filename', () => {
    for (const [href, path] of [
      ['/atlas/home/context/artifacts/a%23b.png', 'artifacts/a#b.png'],
      ['$ATLAS_CONTEXT_DIR/artifacts/a%3Fb.png', 'artifacts/a?b.png'],
      ['/atlas/home/context/artifacts/a%25b.png', 'artifacts/a%b.png'],
      ['/atlas/home/context/artifacts/a%2520b.png', 'artifacts/a%20b.png'],
    ] as const)
      expect(targetOf({ href })).toEqual({ kind: ESessionFileLinkKind.Context, path })
  })

  it('keeps literal encoded characters in a checkout filename', () => {
    for (const [href, path] of [
      ['/work/atlas/src/a%23b.ts', 'src/a#b.ts'],
      ['src/a%3Fb.ts', 'src/a?b.ts'],
      ['/work/atlas/src/a%25b.ts', 'src/a%b.ts'],
      ['src/a%2520b.ts', 'src/a%20b.ts'],
    ] as const)
      expect(targetOf({ href })).toEqual({
        kind: ESessionFileLinkKind.Workspace,
        checkoutId: 'co-1',
        path,
      })
  })

  it('refuses an encoded separator that escapes the root', () => {
    expect(targetOf({ href: '$ATLAS_CONTEXT_DIR/..%2Fsecret' })).toBeUndefined()
    expect(targetOf({ href: '/work/atlas/..%2F..%2Fetc/passwd' })).toBeUndefined()
    expect(targetOf({ href: 'src%2F..%2F..%2Fsecret' })).toBeUndefined()
  })
})

describe('sessionFileLinkTargetOf sandbox alias', () => {
  it('resolves a raw image source without opening a file link', () => {
    const resolve = (path: string) => contextPathOf({ path, sessionId: 'ses-1' })
    expect(resolve('sandbox:/atlas/home/context/artifacts/join%20now.png?q#top')).toBe(
      'artifacts/join now.png',
    )
    expect(resolve('sandbox:///atlas/home/sessions/ses-1/context/a%2520b.png')).toBe('a%20b.png')
    expect(resolve('sandbox://host/sessions/ses-1/context/a.png')).toBeUndefined()
    expect(resolve('sandbox:/atlas/home/context/%2e%2e/a.png')).toBeUndefined()
    expect(resolve('sandbox:/atlas/home/sessions/ses-2/context/a.png')).toBeUndefined()
  })

  it('opens an old uncaptured sandbox image in the context viewer', () => {
    for (const href of [
      'sandbox:/atlas/home/context/artifacts/choose.png',
      'sandbox:///atlas/home/context/artifacts/choose.png',
      'Sandbox:///atlas/home/context/artifacts/choose.png',
      'SANDBOX:/atlas/home/context/artifacts/choose.png',
    ])
      expect(targetOf({ href })).toEqual({
        kind: ESessionFileLinkKind.Context,
        path: 'artifacts/choose.png',
      })
  })

  it('decodes a sandbox path once and strips its query and hash', () => {
    expect(
      targetOf({ href: 'sandbox:/atlas/home/context/artifacts/diff%20shot.png?raw=1#top' }),
    ).toEqual({ kind: ESessionFileLinkKind.Context, path: 'artifacts/diff shot.png' })
  })

  it('resolves a sandbox checkout path and an explicit context path over the base', () => {
    expect(targetOf({ href: 'sandbox:/work/atlas/src/app.ts' })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-1',
      path: 'src/app.ts',
    })
    expect(targetOf({ href: 'sandbox:/atlas/home/context/plan.md', base: WORKSPACE_BASE })).toEqual(
      {
        kind: ESessionFileLinkKind.Context,
        path: 'plan.md',
      },
    )
  })

  it('refuses a malformed, authority, traversal or wrong-session sandbox alias', () => {
    for (const href of [
      'sandbox:relative/choose.png',
      'sandbox://example.com/context/choose.png',
      'sandbox:/atlas/home/context/../secret',
      'sandbox:/atlas/home/uploads/shot.png',
      'sandbox:/atlas/home/sessions/ses-2/context/choose.png',
      'sandbox:$ATLAS_CONTEXT_DIR/plan.md',
    ])
      expect(targetOf({ href })).toBeUndefined()
  })
})

describe('sessionFileLinkTargetOf with a base', () => {
  it('resolves a context link from the viewed file directory', () => {
    expect(targetOf({ href: '../evidence/audit.json', base: CONTEXT_BASE })).toEqual({
      kind: ESessionFileLinkKind.Context,
      path: 'evidence/audit.json',
    })
    expect(targetOf({ href: './notes/02.md', base: CONTEXT_BASE })).toEqual({
      kind: ESessionFileLinkKind.Context,
      path: 'sections/notes/02.md',
    })
  })

  it('keeps the checkout and path of a workspace base', () => {
    expect(targetOf({ href: './lib/b.ts', base: WORKSPACE_BASE })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-2',
      path: 'src/lib/b.ts',
    })
    expect(targetOf({ href: '../main.ts', base: WORKSPACE_BASE })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-2',
      path: 'main.ts',
    })
    expect(targetOf({ href: 'lib/b.ts', base: WORKSPACE_BASE, selectedId: undefined })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-2',
      path: 'src/lib/b.ts',
    })
  })

  it('resolves a rooted scope link from the base scope root', () => {
    expect(targetOf({ href: '/main.ts', base: CONTEXT_BASE })).toEqual({
      kind: ESessionFileLinkKind.Context,
      path: 'main.ts',
    })
  })

  it('lets an explicit context or checkout path override the base', () => {
    expect(targetOf({ href: '$ATLAS_CONTEXT_DIR/plan.md', base: WORKSPACE_BASE })).toEqual({
      kind: ESessionFileLinkKind.Context,
      path: 'plan.md',
    })
    expect(targetOf({ href: '/work/atlas/packages/core/src/a.ts', base: CONTEXT_BASE })).toEqual({
      kind: ESessionFileLinkKind.Workspace,
      checkoutId: 'co-2',
      path: 'src/a.ts',
    })
  })

  it('keeps literal encoded characters in a base filename', () => {
    for (const [href, path] of [
      ['a%23b.md', 'sections/a#b.md'],
      ['./a%3Fb.md', 'sections/a?b.md'],
      ['a%25b.md', 'sections/a%b.md'],
      ['./a%2520b.md', 'sections/a%20b.md'],
    ] as const)
      expect(targetOf({ href, base: CONTEXT_BASE })).toEqual({
        kind: ESessionFileLinkKind.Context,
        path,
      })
  })

  it('refuses an escape from the base root and a non-file link', () => {
    for (const href of ['../..%2Fsecret', 'https://example.com/a.md', '#anchor', '..%2F..%2Fx'])
      expect(targetOf({ href, base: CONTEXT_BASE })).toBeUndefined()
  })
})
