import { describe, expect, it } from 'bun:test'

import { isUnsupportedFactoryError } from '../factory-support'

const trpcError = (args: { message: string; code: string }) =>
  Object.assign(new Error(args.message), { data: { code: args.code } })

describe('an API that is older than the app', () => {
  it('is told apart by the missing procedure', () => {
    const error = trpcError({
      message: 'No procedure found on path "factory.list"',
      code: 'NOT_FOUND',
    })
    expect(isUnsupportedFactoryError(error)).toBe(true)
  })

  it('is told apart by the wording of older servers', () => {
    const error = trpcError({
      message: 'No "query"-procedure on path "factory.read"',
      code: 'NOT_FOUND',
    })
    expect(isUnsupportedFactoryError(error)).toBe(true)
  })

  it('is not a project that does not exist', () => {
    const error = trpcError({ message: 'project p1 was not found', code: 'NOT_FOUND' })
    expect(isUnsupportedFactoryError(error)).toBe(false)
  })

  it('is not a lost connection', () => {
    expect(isUnsupportedFactoryError(new TypeError('Network request failed'))).toBe(false)
    expect(isUnsupportedFactoryError(null)).toBe(false)
  })
})
