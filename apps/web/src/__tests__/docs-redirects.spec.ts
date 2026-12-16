import { expect, test } from 'bun:test'
import { match } from 'next/dist/compiled/path-to-regexp'
import { redirects } from '../../vercel.json'

function destinationFor(url: string) {
  for (const rule of redirects) {
    const result = match<{ path?: string[] }>(rule.source, { strict: true })(url)
    if (result) return rule.destination.replace(':path*', result.params.path?.join('/') ?? '')
  }
  return undefined
}

test('both URL endings preserve the docs home and guide path', () => {
  for (const ending of ['', '/']) {
    expect(destinationFor(`/docs${ending}`)).toBe('https://docs.byatlas.io/')
    expect(destinationFor(`/docs/sdk/reference${ending}`)).toBe(
      'https://docs.byatlas.io/sdk/reference',
    )
  }
  expect(destinationFor('/docs-other/')).toBeUndefined()
})
