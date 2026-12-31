import { describe, expect, it } from 'bun:test'

import { saveFailureReasonOf, savedFileNameOf } from '../save-file-model'

describe('savedFileNameOf', () => {
  it('keeps the real name of a file', () => {
    expect(savedFileNameOf('report.pdf')).toBe('report.pdf')
    expect(savedFileNameOf('Résumé (final) #2.pdf')).toBe('Résumé (final) #2.pdf')
    expect(savedFileNameOf('.env')).toBe('.env')
  })

  it('replaces path separators, reserved and control characters', () => {
    expect(savedFileNameOf('../a/b\\c.txt')).toBe('.._a_b_c.txt')
    expect(savedFileNameOf('what?:"now"\n.md')).toBe('what_now_.md')
  })

  it('names a file that has no usable name', () => {
    expect(savedFileNameOf('')).toBe('file')
    expect(savedFileNameOf('   ')).toBe('file')
    expect(savedFileNameOf('..')).toBe('file')
  })

  it('cuts a long name to fit the file system and keeps the extension', () => {
    const name = savedFileNameOf(`${'é'.repeat(300)}.png`)
    expect(name.endsWith('é.png')).toBe(true)
    expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(200)
  })
})

describe('saveFailureReasonOf', () => {
  it('gives the message of an error', () => {
    expect(saveFailureReasonOf(new Error('this file is over the 100 MB download limit'))).toBe(
      'this file is over the 100 MB download limit',
    )
  })

  it('asks to try again when there is no message', () => {
    expect(saveFailureReasonOf(new Error('  '))).toBe('Try again.')
    expect(saveFailureReasonOf(undefined)).toBe('Try again.')
  })
})
