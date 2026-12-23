import { describe, expect, it } from 'bun:test'

import { messageOf } from '../message-of'

describe('messageOf', () => {
  it.each([
    ['an Error', new Error('boom'), 'boom'],
    ['an Error subclass, without its name', new TypeError('boom'), 'boom'],
    ['an Error with no message', new Error(), ''],
    ['a string', 'boom', 'boom'],
    ['undefined', undefined, 'undefined'],
    ['null', null, 'null'],
    ['a number', 7, '7'],
    ['an object with a message', { message: 'boom' }, '[object Object]'],
    ['an object with its own text', { toString: () => 'its text' }, 'its text'],
  ])('reads %s', (_, failure, text) => {
    expect(messageOf(failure)).toBe(text)
  })
})
