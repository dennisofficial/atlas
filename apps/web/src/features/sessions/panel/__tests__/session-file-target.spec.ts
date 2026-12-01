import { describe, expect, it } from 'bun:test'

import type { CheckoutOption } from '../../checkouts/checkout-options'
import { ESessionFileKind, type SessionFileTarget } from '../context-viewer-state'
import { sessionFileTargetOf } from '../pane-open'

const option = (overrides: Partial<CheckoutOption> = {}): CheckoutOption => ({
  id: 'co-1',
  repo: 'owner/atlas',
  worktree: 'atlas',
  path: '/work/atlas',
  label: 'owner/atlas, main',
  ...overrides,
})

const OPTIONS: readonly CheckoutOption[] = [
  option(),
  option({ id: 'co-2', path: '/work/atlas/packages/core' }),
]

const targetOf = (args: {
  href: string
  options?: readonly CheckoutOption[]
  selectedId?: string | undefined
}): SessionFileTarget | undefined =>
  sessionFileTargetOf({
    href: args.href,
    sessionId: 'ses-1',
    options: args.options ?? OPTIONS,
    selectedId: 'selectedId' in args ? args.selectedId : 'co-1',
  })

describe('sessionFileTargetOf', () => {
  it('opens the operator screenshot path in the context viewer', () => {
    expect(
      targetOf({ href: '/atlas/home/context/artifacts/diff-single-header-desktop.png' }),
    ).toEqual({
      kind: ESessionFileKind.Context,
      path: 'artifacts/diff-single-header-desktop.png',
    })
  })

  it('reads the context env prefixes and the old pod path of this session', () => {
    for (const href of [
      '$ATLAS_CONTEXT_DIR/sections/01.md',
      '${ATLAS_CONTEXT_DIR}/sections/01.md',
      '/atlas/home/sessions/ses-1/context/sections/01.md',
    ])
      expect(targetOf({ href })).toEqual({
        kind: ESessionFileKind.Context,
        path: 'sections/01.md',
      })
  })

  it('decodes a path and strips its query and hash', () => {
    expect(targetOf({ href: '/atlas/home/context/artifacts/diff%20shot.png?raw=1#top' })).toEqual({
      kind: ESessionFileKind.Context,
      path: 'artifacts/diff shot.png',
    })
  })

  it('lets the longest checkout root win an absolute path', () => {
    expect(targetOf({ href: '/work/atlas/src/app.ts' })).toEqual({
      kind: ESessionFileKind.Workspace,
      checkoutId: 'co-1',
      path: 'src/app.ts',
    })
    expect(targetOf({ href: '/work/atlas/packages/core/src/a.ts' })).toEqual({
      kind: ESessionFileKind.Workspace,
      checkoutId: 'co-2',
      path: 'src/a.ts',
    })
  })

  it('roots a relative path in the selected checkout and normalizes it', () => {
    expect(targetOf({ href: 'src/app.ts' })).toEqual({
      kind: ESessionFileKind.Workspace,
      checkoutId: 'co-1',
      path: 'src/app.ts',
    })
    expect(targetOf({ href: './src/../lib/a.ts' })).toEqual({
      kind: ESessionFileKind.Workspace,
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
    const inside = option({ id: 'co-3', path: '/atlas/home' })
    expect(targetOf({ href: '/atlas/home/context/plan.md', options: [inside] })).toEqual({
      kind: ESessionFileKind.Context,
      path: 'plan.md',
    })
  })
})
