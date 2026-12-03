import { describe, expect, it } from 'bun:test'
import { dataSizeLabel } from '../data-size'

describe('dataSizeLabel', () => {
  it('labels a byte count', () => {
    expect(dataSizeLabel(0)).toBe('0 B')
    expect(dataSizeLabel(12)).toBe('12 B')
    expect(dataSizeLabel(1023)).toBe('1023 B')
  })

  it('labels a kilobyte count to one decimal', () => {
    expect(dataSizeLabel(1024)).toBe('1.0 KB')
    expect(dataSizeLabel(3482)).toBe('3.4 KB')
    expect(dataSizeLabel(1024 * 1024 - 1)).toBe('1024.0 KB')
  })

  it('labels a megabyte count to one decimal', () => {
    expect(dataSizeLabel(1024 * 1024)).toBe('1.0 MB')
    expect(dataSizeLabel(1024 * 1024 * 1.5)).toBe('1.5 MB')
  })
})
