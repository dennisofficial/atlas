import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pruneCache, recordName } from '../src/record-files'

let cache: string

beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), 'bun-test-incremental-records-'))
})

afterEach(() => {
  rmSync(cache, { recursive: true, force: true })
})

const passedAt = (minute: number) => new Date(Date.UTC(2026, 9, 20, 0, minute)).toISOString()

function record(params: { cache?: string; key?: string; test: string; minute: number }) {
  const { key = 'packages-a/key', test: spec, minute } = params
  const content = `${spec}@${minute}`
  const name = recordName({ test: spec, passedAt: passedAt(minute), content })
  const directory = join(params.cache ?? cache, key)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, name), content)
  return name
}

const namesIn = (key = 'packages-a/key', from = cache) => readdirSync(join(from, key)).sort()

describe('pruneCache', () => {
  test('keeps the two newest records of each spec', () => {
    const [, second, third] = [1, 2, 3].map((minute) => record({ test: 'a.spec.ts', minute }))
    const only = record({ test: 'b.spec.ts', minute: 0 })
    pruneCache(cache)
    expect(namesIn()).toEqual([second, third, only].map(String).sort())
  })

  test('orders records by the time they passed, not by the text of the time', () => {
    const early = recordName({
      test: 'a.spec.ts',
      passedAt: '1970-01-01T00:00:09.000Z',
      content: '',
    })
    mkdirSync(join(cache, 'packages-a/key'), { recursive: true })
    writeFileSync(join(cache, 'packages-a/key', early), '')
    const newest = [1, 2].map((minute) => record({ test: 'a.spec.ts', minute }))
    pruneCache(cache)
    expect(namesIn()).toEqual(newest.sort())
  })

  test('stops shard caches that are merged on every run from growing', () => {
    const shards = [0, 1, 2].map((shard) => join(cache, `shard-${shard}`))
    const sizes = Array.from({ length: 6 }, (_, run) => {
      const merged = shards.map((_shard, index) => {
        const target = join(cache, `run-${run}-${index}`)
        for (const saved of shards)
          if (existsSync(saved)) cpSync(saved, target, { recursive: true })
        record({ cache: target, test: `${index}.spec.ts`, minute: run })
        pruneCache(target)
        return target
      })
      for (const [index, target] of merged.entries()) {
        rmSync(shards[index] ?? '', { recursive: true, force: true })
        cpSync(target, shards[index] ?? '', { recursive: true })
      }
      return Math.max(...shards.map((saved) => namesIn('packages-a/key', saved).length))
    })
    expect(sizes.at(-1)).toBe(6)
    expect(Math.max(...sizes)).toBe(6)
  })

  test('drops all but the two newest global keys of a project, of any project', () => {
    for (const project of ['packages-a', 'packages-b']) {
      for (const minute of [1, 2, 3]) {
        record({ key: `${project}/key-${minute}`, test: 'a.spec.ts', minute })
      }
    }
    pruneCache(cache)
    expect(readdirSync(join(cache, 'packages-a')).sort()).toEqual(['key-2', 'key-3'])
    expect(readdirSync(join(cache, 'packages-b')).sort()).toEqual(['key-2', 'key-3'])
  })

  test('counts a record named before pass times as the oldest', () => {
    const untimed = `${recordName({ test: 'a.spec.ts', passedAt: passedAt(0), content: '' }).slice(0, 24)}.0123456789abcdef.json`
    mkdirSync(join(cache, 'packages-a/key'), { recursive: true })
    writeFileSync(join(cache, 'packages-a/key', untimed), '')
    const timed = [1, 2].map((minute) => record({ test: 'a.spec.ts', minute }))
    pruneCache(cache)
    expect(namesIn()).toEqual(timed.sort())
  })

  test('never deletes a file it did not name', () => {
    const foreign = ['src/one/index.ts', 'src/two/index.ts', 'src/three/package.json']
    for (const path of foreign) {
      mkdirSync(join(cache, path, '..'), { recursive: true })
      writeFileSync(join(cache, path), '')
    }
    pruneCache(cache)
    expect(foreign.filter((path) => !existsSync(join(cache, path)))).toEqual([])
  })

  test('a missing cache is nothing to prune', () => {
    expect(() => pruneCache(join(cache, 'absent'))).not.toThrow()
  })
})
