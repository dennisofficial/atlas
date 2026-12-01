import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { startBoxSweeper } from '../box-sweeper'
import { waitUntil } from './box-rig'

let root = ''

const box = (args: { name: string; ageMs: number; held?: boolean }): string => {
  const dir = join(root, 'atlas-work', args.name)
  mkdirSync(dir, { recursive: true })
  if (args.held === true) writeFileSync(join(dir, 'cgroup.procs'), '9\n')
  const at = new Date(Date.now() - args.ageMs)
  utimesSync(dir, at, at)
  return dir
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'atlas-box-sweeper-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('startBoxSweeper', () => {
  it('sweeps old empty boxes before it returns, and keeps young and held ones', () => {
    const old = box({ name: 'w-100-aaaaaa', ageMs: 60_000 })
    const young = box({ name: 'w-101-bbbbbb', ageMs: 100 })
    const held = box({ name: 'w-102-cccccc', ageMs: 60_000, held: true })

    const sweeper = startBoxSweeper({ root })
    sweeper.stop()

    expect(existsSync(old)).toBe(false)
    expect(existsSync(young)).toBe(true)
    expect(existsSync(held)).toBe(true)
  })

  it('sweeps again on its timer until it is stopped', async () => {
    const sweeper = startBoxSweeper({ root, intervalMs: 20, minAgeMs: 0 })
    try {
      const late = box({ name: 'w-200-dddddd', ageMs: 60_000 })
      await waitUntil({ check: () => !existsSync(late) })
      sweeper.stop()
      const after = box({ name: 'w-201-eeeeee', ageMs: 60_000 })
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(existsSync(after)).toBe(true)
    } finally {
      sweeper.stop()
    }
  })

  it('does not throw when atlas-work does not exist', () => {
    expect(() => startBoxSweeper({ root }).stop()).not.toThrow()
  })
})
