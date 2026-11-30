import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type FixtureEventRow = {
  threadId: string
  seq: number
  id: string
  epoch: number
  type: string
  runId: string
  at: string
  prevHash: string
  hash: string
  canonical: string
}

type Row = Record<string, unknown>

export type ProdFixture = {
  dir: string
  session: Row
  threads: Row[]
  inbox: Row[]
  views: Row[]
  branches: Row[]
  blobs: Row[]
  blobRefs: Row[]
  mainThreadId: string
  threadIds: string[]
  eventsOf(threadId: string): FixtureEventRow[]
}

const jsonOf = (path: string): Row[] => JSON.parse(readFileSync(path, 'utf8')) as Row[]

export const fixtureExists = (dir: string): boolean => existsSync(join(dir, 'meta.json'))

export const loadFixture = (dir: string): ProdFixture => {
  const session = jsonOf(join(dir, 'session.json'))[0]
  if (session === undefined) throw new Error(`no session row in ${dir}`)
  const threads = jsonOf(join(dir, 'threads.json'))
  return {
    dir,
    session,
    threads,
    inbox: jsonOf(join(dir, 'inbox.json')),
    views: jsonOf(join(dir, 'views.json')),
    branches: jsonOf(join(dir, 'branches.json')),
    blobs: jsonOf(join(dir, 'blobs.json')),
    blobRefs: jsonOf(join(dir, 'blobrefs.json')),
    mainThreadId: String(session.mainThreadId),
    threadIds: threads.map((thread) => String(thread.id)),
    eventsOf: (threadId) =>
      readFileSync(join(dir, 'events', `${threadId}.jsonl`), 'utf8')
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line) as FixtureEventRow),
  }
}
