import { EContextFileKind } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { describe, expect, it } from 'bun:test'

import { CONTEXT_ROWS_MAX_AGE_MS } from '../context-row-copy'
import { bytesOf, fakeFs, NOW, putFile, removeFile, rig, ROOT, SESSION } from './context-mirror-rig'

const observed = async () => {
  const fs = fakeFs()
  const trace = new RecordingTracer()
  const clock = { at: NOW }
  putFile({ fs, path: 'notes.md', text: 'one' })
  putFile({ fs, path: 'other.md', text: 'two' })
  const context = await rig({ fs, trace, now: () => clock.at })
  const { plane } = context
  const list = plane.listContextFiles.bind(plane)
  const commit = plane.commitContextFile.bind(plane)
  const remove = plane.removeContextFiles.bind(plane)
  const calls = { reads: 0, commits: 0, removals: 0 }
  plane.listContextFiles = (params) => {
    calls.reads += 1
    return list(params)
  }
  plane.commitContextFile = (params) => {
    calls.commits += 1
    return commit(params)
  }
  plane.removeContextFiles = (params) => {
    calls.removals += 1
    return remove(params)
  }
  const stored = async () => {
    const rows = await list({ sessionId: SESSION })
    return rows.map((row) => [row.path, row.size])
  }
  return { ...context, trace, clock, calls, stored }
}

const edit = (args: { fs: ReturnType<typeof fakeFs>; text: string }) =>
  putFile({ fs: args.fs, path: 'notes.md', text: args.text, mtimeMs: NOW + args.text.length })

describe('ContextMirror remembering its rows', () => {
  it('publishes a change and removes a deletion without a second full read', async () => {
    const { mirror, fs, calls, stored, announces, trace } = await observed()
    await mirror.rescanNow()
    edit({ fs, text: 'one, edited' })
    removeFile({ fs, path: 'other.md' })

    await mirror.rescanNow()

    expect(calls.reads).toBe(1)
    expect(await stored()).toEqual([['notes.md', 11]])
    expect(announces.at(-1)).toEqual(['notes.md', 'other.md'])
    expect(
      trace.named(ESpan.ContextMirror).map((span) => span.fields.extra?.['mirror.remembered']),
    ).toEqual([false, true])
  })

  it('writes and announces nothing for an unchanged tree', async () => {
    const { mirror, calls, announces, content } = await observed()
    await mirror.rescanNow()

    for (let scan = 0; scan < 5; scan += 1) await mirror.rescanNow()

    expect(calls).toEqual({ reads: 1, commits: 2, removals: 0 })
    expect(announces).toHaveLength(1)
    expect(content.puts).toHaveLength(2)
  })

  it('reads in full again once the copy is older than the limit', async () => {
    const { mirror, clock, calls } = await observed()
    await mirror.rescanNow()

    clock.at = NOW + CONTEXT_ROWS_MAX_AGE_MS
    await mirror.rescanNow()
    expect(calls.reads).toBe(1)

    clock.at += 1
    await mirror.rescanNow()

    expect(calls).toEqual({ reads: 2, commits: 2, removals: 0 })
  })

  it('corrects a row another mirror wrote, once the copy is older than the limit', async () => {
    const { mirror, plane, clock, stored } = await observed()
    await mirror.rescanNow()
    await plane.upsertContextFiles({
      sessionId: SESSION,
      files: [
        {
          path: 'notes.md',
          digest: 'digest-of-the-old-instance',
          size: 99,
          mime: 'text/markdown',
          kind: EContextFileKind.Text,
          mtimeMs: NOW - 1,
        },
      ],
    })

    await mirror.rescanNow()
    expect(await stored()).toContainEqual(['notes.md', 99])

    clock.at = NOW + CONTEXT_ROWS_MAX_AGE_MS + 1
    await mirror.rescanNow()

    expect(await stored()).toContainEqual(['notes.md', 3])
  })

  it('corrects a row another mirror wrote when asked for a scan in full', async () => {
    const { mirror, plane, calls, stored } = await observed()
    await mirror.rescanNow()
    await plane.removeContextFiles({ sessionId: SESSION, paths: ['notes.md'] })

    await mirror.rescanInFull()

    expect(calls.reads).toBe(2)
    expect(await stored()).toContainEqual(['notes.md', 3])
  })

  it('reads in full and retries after a commit that throws', async () => {
    const { mirror, plane, fs, calls, stored, errors } = await observed()
    await mirror.rescanNow()
    const counting = plane.commitContextFile
    plane.commitContextFile = () => Promise.reject(new Error('connection reset'))
    edit({ fs, text: 'one, edited' })
    await mirror.rescanNow()
    plane.commitContextFile = counting

    await mirror.rescanNow()

    expect(errors).toHaveLength(1)
    expect(calls.reads).toBe(2)
    expect(await stored()).toContainEqual(['notes.md', 11])
  })

  it('reads in full and retries after a commit that stores nothing', async () => {
    const { mirror, plane, fs, calls, stored, announces } = await observed()
    await mirror.rescanNow()
    const counting = plane.commitContextFile
    plane.commitContextFile = async () => false
    edit({ fs, text: 'one, edited' })
    await mirror.rescanNow()
    plane.commitContextFile = counting
    expect(announces).toHaveLength(1)

    await mirror.rescanNow()

    expect(calls.reads).toBe(2)
    expect(await stored()).toContainEqual(['notes.md', 11])
    expect(announces.at(-1)).toEqual(['notes.md'])
  })

  it('reads in full and retries after a removal that throws', async () => {
    const { mirror, plane, fs, calls, stored, announces } = await observed()
    await mirror.rescanNow()
    const counting = plane.removeContextFiles
    plane.removeContextFiles = () => Promise.reject(new Error('connection reset'))
    removeFile({ fs, path: 'other.md' })
    await mirror.rescanNow()
    plane.removeContextFiles = counting

    await mirror.rescanNow()

    expect(calls.reads).toBe(2)
    expect(await stored()).toEqual([['notes.md', 3]])
    expect(announces.at(-1)).toEqual(['other.md'])
  })

  it('reads in full after a scan that fails', async () => {
    const { mirror, fs, calls, errors } = await observed()
    await mirror.rescanNow()
    const files = new Map(fs.files)
    fs.files.clear()
    fs.partialScan = true
    await mirror.rescanNow()
    for (const [path, file] of files) fs.files.set(path, file)
    fs.partialScan = false

    await mirror.rescanNow()

    expect(errors).toHaveLength(1)
    expect(calls.reads).toBe(2)
  })

  it('retries a failed upload on the next scan without a full read', async () => {
    const { mirror, fs, calls, stored } = await observed()
    await mirror.rescanNow()
    edit({ fs, text: 'one, edited' })
    fs.failDigests.add(`${ROOT}/notes.md`)
    await mirror.rescanNow()
    fs.failDigests.clear()

    await mirror.rescanNow()

    expect(calls.reads).toBe(1)
    expect(await stored()).toContainEqual(['notes.md', 11])
  })

  it('remembers the size it stored, not the size it scanned', async () => {
    const { mirror, fs, calls, stored } = await observed()
    await mirror.rescanNow()
    edit({ fs, text: 'one, edited' })
    fs.onScan = () => {
      fs.onScan = undefined
      fs.files.set(`${ROOT}/notes.md`, {
        bytes: bytesOf('one, edited again'),
        mtimeMs: NOW + 'one, edited'.length,
      })
    }
    await mirror.rescanNow()
    const commits = calls.commits

    await mirror.rescanNow()

    expect(calls.commits).toBe(commits)
    expect(calls.reads).toBe(1)
    expect(await stored()).toContainEqual(['notes.md', 17])
  })
})
