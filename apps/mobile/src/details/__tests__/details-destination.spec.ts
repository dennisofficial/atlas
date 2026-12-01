import { describe, expect, it } from 'bun:test'

import {
  detailsDestinationOf,
  detailsHrefOf,
  EDetailsDestination,
  keepsDetailsOpenOnBlur,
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

  it('answers nothing when a param is missing', () => {
    expect(
      detailsDestinationOf({ kind: EDetailsDestination.Shell, params: { id: 's1' } }),
    ).toBeUndefined()
    expect(
      detailsDestinationOf({ kind: EDetailsDestination.File, params: { path: 'a' } }),
    ).toBeUndefined()
  })
})

describe('keepsDetailsOpenOnBlur', () => {
  it('keeps the card open while a details screen is on top', () => {
    expect(keepsDetailsOpenOnBlur('[id]/file')).toBe(true)
    expect(keepsDetailsOpenOnBlur('[id]/service')).toBe(true)
    expect(keepsDetailsOpenOnBlur('[id]/shell')).toBe(true)
  })

  it('closes the card for any other screen', () => {
    expect(keepsDetailsOpenOnBlur('index')).toBe(false)
    expect(keepsDetailsOpenOnBlur('[id]')).toBe(false)
    expect(keepsDetailsOpenOnBlur(undefined)).toBe(false)
  })
})
