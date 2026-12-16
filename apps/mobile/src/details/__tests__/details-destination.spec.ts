import { ESessionFileLinkKind } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import {
  detailsDestinationOf,
  detailsHrefOf,
  EDetailsDestination,
  keepsDetailsOpenOnBlur,
  sessionFileRootHrefOf,
  type TDetailsHref,
} from '../details-destination'

const filePathOf = (href: TDetailsHref): string | undefined =>
  href.pathname === '/sessions/[id]/file' ? href.params.path : undefined

describe('detailsHrefOf', () => {
  it('routes a file under the session with its path', () => {
    expect(
      detailsHrefOf({
        kind: EDetailsDestination.File,
        sessionId: 's1',
        path: 'notes/plan.md',
        title: 'plan.md',
      }),
    ).toEqual({
      pathname: '/sessions/[id]/file',
      params: { id: 's1', title: 'plan.md', path: 'notes/plan.md' },
    })
  })

  it('routes a workspace file with its checkout and leaves a context file unchanged', () => {
    expect(
      detailsHrefOf({
        kind: EDetailsDestination.File,
        sessionId: 's1',
        path: 'src/app.ts',
        title: 'app.ts',
        checkoutId: 'c1',
      }),
    ).toEqual({
      pathname: '/sessions/[id]/file',
      params: { id: 's1', title: 'app.ts', path: 'src/app.ts', checkoutId: 'c1' },
    })
    const context = detailsHrefOf({
      kind: EDetailsDestination.File,
      sessionId: 's1',
      path: 'notes/plan.md',
      title: 'plan.md',
    })
    expect(Object.keys(context.params)).toEqual(['id', 'title', 'path'])
  })

  it('routes a service log and a shell output', () => {
    expect(
      detailsHrefOf({
        kind: EDetailsDestination.Service,
        sessionId: 's1',
        serviceId: 'web',
        title: 'web',
      }).params,
    ).toEqual({ id: 's1', title: 'web', serviceId: 'web' })
    expect(
      detailsHrefOf({
        kind: EDetailsDestination.Shell,
        sessionId: 's1',
        shellId: 'sh1',
        title: 'build',
      }),
    ).toEqual({
      pathname: '/sessions/[id]/shell',
      params: { id: 's1', title: 'build', shellId: 'sh1' },
    })
  })
})

describe('TDetailsHref', () => {
  it('narrows each route to the params that route needs', () => {
    expect(
      filePathOf(
        detailsHrefOf({
          kind: EDetailsDestination.File,
          sessionId: 's1',
          path: 'notes/plan.md',
          title: 'plan.md',
        }),
      ),
    ).toBe('notes/plan.md')
    expect(
      filePathOf(
        detailsHrefOf({
          kind: EDetailsDestination.Shell,
          sessionId: 's1',
          shellId: 'sh1',
          title: 'build',
        }),
      ),
    ).toBeUndefined()
  })
})

describe('detailsDestinationOf', () => {
  it('reads back what detailsHrefOf wrote', () => {
    const destination = {
      kind: EDetailsDestination.File as const,
      sessionId: 's1',
      path: 'a/b.ts',
      title: 'b.ts',
    }
    expect(
      detailsDestinationOf({
        kind: EDetailsDestination.File,
        params: detailsHrefOf(destination).params,
      }),
    ).toEqual(destination)
  })

  it('reads back a workspace file checkout', () => {
    const destination = {
      kind: EDetailsDestination.File as const,
      sessionId: 's1',
      path: 'src/app.ts',
      title: 'app.ts',
      checkoutId: 'c1',
    }
    expect(
      detailsDestinationOf({
        kind: EDetailsDestination.File,
        params: detailsHrefOf(destination).params,
      }),
    ).toEqual(destination)
  })

  it('answers nothing when a param is missing', () => {
    expect(
      detailsDestinationOf({ kind: EDetailsDestination.Shell, params: { id: 's1' } }),
    ).toBeUndefined()
    expect(
      detailsDestinationOf({ kind: EDetailsDestination.File, params: { path: 'a' } }),
    ).toBeUndefined()
  })
})

describe('sessionFileRootHrefOf', () => {
  it('pushes the root file route with the parent session and the checkout', () => {
    expect(
      sessionFileRootHrefOf({
        sessionId: 's1',
        target: { kind: ESessionFileLinkKind.Workspace, checkoutId: 'c1', path: 'src/app.ts' },
      }),
    ).toEqual({
      pathname: '/session-file',
      params: { id: 's1', title: 'app.ts', path: 'src/app.ts', checkoutId: 'c1' },
    })
  })

  it('keeps a context target free of a checkout key', () => {
    const href = sessionFileRootHrefOf({
      sessionId: 's1',
      target: { kind: ESessionFileLinkKind.Context, path: 'artifacts/shot.png' },
    })
    expect(href.pathname).toBe('/session-file')
    expect(href.params).toEqual({ id: 's1', title: 'shot.png', path: 'artifacts/shot.png' })
    expect(detailsDestinationOf({ kind: EDetailsDestination.File, params: href.params })).toEqual({
      kind: EDetailsDestination.File,
      sessionId: 's1',
      path: 'artifacts/shot.png',
      title: 'shot.png',
    })
  })
})

describe('snapshot destinations', () => {
  const snapshot = { uploadId: 'up_9', name: 'report.md' }

  it('routes a saved copy to the file viewer and reads it back', () => {
    const href = detailsHrefOf({
      kind: EDetailsDestination.File,
      sessionId: 's1',
      snapshot,
      title: 'report.md',
    })
    expect(href).toEqual({
      pathname: '/session-file',
      params: { id: 's1', title: 'report.md', snapshot: 'up_9', name: 'report.md' },
    })
    expect(detailsDestinationOf({ kind: EDetailsDestination.File, params: href.params })).toEqual({
      kind: EDetailsDestination.File,
      sessionId: 's1',
      snapshot,
      title: 'report.md',
    })
  })

  it('keeps a snapshot destination without a path, and answers nothing when the name is missing', () => {
    expect(
      detailsDestinationOf({
        kind: EDetailsDestination.File,
        params: { id: 's1', snapshot: 'up_9' },
      }),
    ).toBeUndefined()
  })

  it('keeps the same-session source of a live capture through the route round trip', () => {
    const live = { uploadId: 'up_9', name: 'report.md', source: 'artifacts/report.md' }
    const href = detailsHrefOf({
      kind: EDetailsDestination.File,
      sessionId: 's1',
      snapshot: live,
      title: 'report.md',
    })
    expect(detailsDestinationOf({ kind: EDetailsDestination.File, params: href.params })).toEqual({
      kind: EDetailsDestination.File,
      sessionId: 's1',
      snapshot: live,
      title: 'report.md',
    })
  })
})

describe('keepsDetailsOpenOnBlur', () => {
  it('keeps the card open while a details screen is on top', () => {
    expect(keepsDetailsOpenOnBlur('[id]/file')).toBe(true)
    expect(keepsDetailsOpenOnBlur('[id]/service')).toBe(true)
    expect(keepsDetailsOpenOnBlur('[id]/shell')).toBe(true)
    expect(keepsDetailsOpenOnBlur('session-file')).toBe(true)
  })

  it('closes the card for any other screen', () => {
    expect(keepsDetailsOpenOnBlur('index')).toBe(false)
    expect(keepsDetailsOpenOnBlur('[id]')).toBe(false)
    expect(keepsDetailsOpenOnBlur(undefined)).toBe(false)
  })
})
