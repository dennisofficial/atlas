import { describe, expect, it } from 'bun:test'

import { artifactDataRouteOf, artifactDetailRouteOf } from '../artifact-routes'

describe('artifact routes', () => {
  it('opens a detail screen by subdomain', () => {
    expect(artifactDetailRouteOf({ subdomain: 'quiet-otter' })).toEqual({
      pathname: '/artifacts/[subdomain]',
      params: { subdomain: 'quiet-otter' },
    })
  })
  it('opens an existing key and a new key in the data editor', () => {
    expect(artifactDataRouteOf({ subdomain: 'quiet-otter', key: 'notes/today' })).toEqual({
      pathname: '/artifacts/[subdomain]/data',
      params: { subdomain: 'quiet-otter', key: 'notes/today' },
    })
    expect(artifactDataRouteOf({ subdomain: 'quiet-otter' })).toEqual({
      pathname: '/artifacts/[subdomain]/data',
      params: { subdomain: 'quiet-otter', key: '' },
    })
  })
})
