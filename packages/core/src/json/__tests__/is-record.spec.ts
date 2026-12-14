import { describe, expect, it } from 'bun:test'

import { isRecord } from '../is-record'

describe('isRecord', () => {
  it.each([
    ['a plain object', {}, true],
    ['an object with keys', { a: 1 }, true],
    ['an object with no prototype', Object.create(null), true],
    ['a class instance', new Date(0), true],
    ['a map', new Map(), true],
    ['null', null, false],
    ['undefined', undefined, false],
    ['an empty list', [], false],
    ['a list of objects', [{ a: 1 }], false],
    ['a string', 'a', false],
    ['a number', 1, false],
    ['a boolean', true, false],
    ['a function', () => 1, false],
  ])('reads %s as a record: %p', (_, value, expected) => {
    expect(isRecord(value)).toBe(expected)
  })
})
