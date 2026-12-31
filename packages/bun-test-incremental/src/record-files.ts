import { readdirSync, rmdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from './digest'

export const RECORDS_PER_TEST = 2
const KEYS_PER_PROJECT = 2
const STEM_LENGTH = 24
const RECORD_NAME = /^([0-9a-f]{24})\.(?:(\d+)\.)?[0-9a-f]{16}\.json$/

export const stemOf = (test: string) => sha256(test, STEM_LENGTH)

export function recordName(params: { test: string; passedAt: string; content: string }) {
  const { test, passedAt, content } = params
  return `${stemOf(test)}.${Date.parse(passedAt)}.${sha256(content)}.json`
}

const passTimeOf = (name: string) => Number(RECORD_NAME.exec(name)?.[2] ?? 0)

function entriesOf(directory: string, kind: 'file' | 'dir') {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => (kind === 'dir' ? entry.isDirectory() : entry.isFile()))
      .map((entry) => entry.name)
  } catch {
    return []
  }
}

export function removeQuietly(path: string) {
  try {
    rmSync(path, { force: true })
  } catch {
    // An unremovable file only costs disk; a later run prunes it again.
  }
}

function removeIfEmpty(directory: string) {
  try {
    rmdirSync(directory)
  } catch {
    // It holds a file this package did not write.
  }
}

function pruneRecords(params: { directory: string; names: readonly string[] }) {
  const { directory, names } = params
  const newestFirst = [...names].sort((left, right) => passTimeOf(right) - passTimeOf(left))
  const kept = new Map<string, number>()
  for (const name of newestFirst) {
    const stem = name.slice(0, STEM_LENGTH)
    const count = kept.get(stem) ?? 0
    if (count < RECORDS_PER_TEST) kept.set(stem, count + 1)
    else removeQuietly(join(directory, name))
  }
}

/**
 * CI merges the caches of eight shards, and a shard runs only its own spec files, so a record that
 * one shard drops comes back from the others. Every run therefore applies the same limits to the
 * records of every project, whether or not it ran a spec of that project.
 */
export function pruneCache(cacheRoot: string) {
  for (const project of entriesOf(cacheRoot, 'dir')) {
    const keys = entriesOf(join(cacheRoot, project), 'dir').map((key) => {
      const directory = join(cacheRoot, project, key)
      const names = entriesOf(directory, 'file').filter((name) => RECORD_NAME.test(name))
      const newest = names.reduce((latest, name) => Math.max(latest, passTimeOf(name)), 0)
      return { directory, names, newest }
    })
    keys.sort((left, right) => right.newest - left.newest)
    for (const key of keys.slice(0, KEYS_PER_PROJECT)) pruneRecords(key)
    for (const { directory, names } of keys.slice(KEYS_PER_PROJECT)) {
      for (const name of names) removeQuietly(join(directory, name))
      removeIfEmpty(directory)
    }
  }
}
