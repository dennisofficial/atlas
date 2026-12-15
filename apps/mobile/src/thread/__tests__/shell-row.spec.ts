import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SRC = join(import.meta.dir, '../..')
const ROW = 'thread/components/shell-row.tsx'

const sourceOf = (): string => readFileSync(join(SRC, ROW), 'utf8')

describe('the background shell row', () => {
  it('puts the state mark in the left status column', () => {
    const source = sourceOf()
    const command = source.indexOf('{row.command}')

    expect(source).not.toContain('ActivityIndicator')
    expect(source).toContain('icon={CircleCheck}')
    expect(source).toContain('icon={CircleX}')
    expect(source.indexOf('icon={CircleCheck}')).toBeLessThan(command)
    expect(source.indexOf('icon={CircleX}')).toBeLessThan(command)
  })

  it('shows the terminal icon after the title, like an agent row shows its model mark', () => {
    const source = sourceOf()
    const command = source.indexOf('{row.command}')
    const terminal = source.indexOf('icon={Terminal}')

    expect(terminal).toBeGreaterThan(command)
    expect(source).toContain('styles.terminal')
  })

  it('reads the elapsed time at the tail', () => {
    const source = sourceOf()
    const command = source.indexOf('{row.command}')

    expect(source.indexOf('shellElapsedOf(row, now)')).toBeGreaterThan(command)
  })
})
