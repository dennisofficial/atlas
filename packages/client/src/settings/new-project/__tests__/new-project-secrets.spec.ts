import { describe, expect, it } from 'bun:test'

import { parseEnvLines } from '../../access/secrets'
import { projectSecretsErrorOf, SECRET_NAME_FORMAT_MESSAGE } from '../new-project-secrets'

describe('projectSecretsErrorOf', () => {
  it('allows optional values and valid case-sensitive environment names', () => {
    expect(projectSecretsErrorOf([])).toBeNull()
    expect(
      projectSecretsErrorOf([
        { name: '_token2', value: ' ' },
        { name: '_TOKEN2', value: 'x' },
      ]),
    ).toBeNull()
  })

  it('rejects invalid or oversized names, duplicates, and empty values', () => {
    for (const name of ['', '2TOKEN', 'API-KEY', 'x'.repeat(201)]) {
      expect(projectSecretsErrorOf([{ name, value: 'x' }])).toBe(SECRET_NAME_FORMAT_MESSAGE)
    }
    expect(projectSecretsErrorOf([{ name: 'TOKEN', value: '' }])).toContain('Enter a value')
    expect(
      projectSecretsErrorOf([
        { name: 'TOKEN', value: 'a' },
        { name: 'TOKEN', value: 'b' },
      ]),
    ).toContain('Duplicate name')
  })

  it('parses .env pairs with equals in values and identifies malformed lines', () => {
    expect(parseEnvLines('# comment\n\nAPI_KEY=abc=def\nTOKEN=secret')).toEqual({
      pairs: [
        { name: 'API_KEY', value: 'abc=def' },
        { name: 'TOKEN', value: 'secret' },
      ],
      invalid: [],
    })
    expect(parseEnvLines('invalid\nKEY=')).toEqual({
      pairs: [{ name: 'KEY', value: '' }],
      invalid: [1],
    })
    expect(projectSecretsErrorOf(parseEnvLines('KEY=').pairs)).not.toBeNull()
  })
})
