import { describe, expect, it } from 'bun:test'
import { VALID_ENV } from './valid-env.fixture'
import { validatedEnvService } from './validated-env'

describe('validatedEnvService', () => {
  it('answers the port the environment names, as a number', () => {
    expect(validatedEnvService({ ...VALID_ENV, PORT: '4100' }).get('PORT')).toBe(4100)
  })

  it('answers the default port when the environment names none', () => {
    expect(validatedEnvService(VALID_ENV).get('PORT')).toBe(3400)
  })

  it('refuses an invalid environment and names the bad key', () => {
    expect(() => validatedEnvService({ ...VALID_ENV, DATABASE_URL: 'mysql://nope' })).toThrow(
      /invalid environment:[\s\S]*DATABASE_URL/,
    )
  })
})
