import { describe, expect, it } from 'bun:test'

import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { CONTEXT_SCAN_LIMIT } from '../daemon-context'
import {
  bytesOf,
  fakeFs,
  NOW,
  putFile,
  removeFile,
  rig,
  ROOT,
  rowsOf,
  settle,
  until,
} from './context-mirror-rig'

const LATENCY_MS = 20

const manyFiles = (count: number) => {
  const fs = fakeFs()
  for (let index = 0; index < count; index += 1) {
    putFile({ fs, path: `file-${index}.md`, bytes: bytesOf(`text ${index}`) })
  }
  return fs
}

describe('ContextMirror publishing', () => {
  it('indexes each file only after its own bytes are stored', async () => {
    const fs = manyFiles(12)
    const { mirror, order } = await rig({ fs })

    await mirror.rescanNow()

    const upserts = order.filter((entry) => entry.startsWith('upsert:'))
    expect(upserts).toHaveLength(12)
    for (const upsert of upserts) {
      const path = upsert.slice('upsert:'.length)
      const stored = order.indexOf(`put:${path}`)
      expect(stored).toBeGreaterThanOrEqual(0)
      expect(stored).toBeLessThan(order.indexOf(upsert))
    }
  })

  it('uploads several files at once and commits at most two at a time', async () => {
    const fs = manyFiles(24)
    fs.latencyMs = LATENCY_MS
    const context = await rig({ fs, commitMs: LATENCY_MS })

    await context.mirror.rescanNow()

    expect(await rowsOf({ plane: context.plane })).toHaveLength(24)
    expect(context.peaks.digests).toBeGreaterThan(2)
    expect(context.peaks.digests).toBeLessThanOrEqual(8)
    expect(context.peaks.commits).toBe(2)
  })

  it('publishes the newest file before the older files of a big tree', async () => {
    const fs = fakeFs()
    for (let index = 0; index < 20; index += 1) {
      putFile({ fs, path: `file-${index}.js`, text: `${index}` })
    }
    putFile({ fs, path: 'round-2/shots/report.md', text: 'the result', mtimeMs: NOW + 1000 })
    const { mirror } = await rig({ fs })

    await mirror.rescanNow()

    expect(fs.digests[0]).toBe(`${ROOT}/round-2/shots/report.md`)
  })

  it('mirrors a new deep file in a folder that is already over the scan limit', async () => {
    const fs = fakeFs()
    for (let index = 0; index < CONTEXT_SCAN_LIMIT + 5; index += 1) {
      putFile({ fs, path: `file-${index}.png`, text: 'same' })
    }
    const trace = new RecordingTracer()
    const { mirror, plane } = await rig({ fs, trace })
    await mirror.rescanNow()
    putFile({ fs, path: 'round-7/shots/new.png', text: 'new', mtimeMs: NOW + 1000 })

    await mirror.rescanNow()

    const paths = (await rowsOf({ plane })).map((row) => row.path)
    expect(paths).toContain('round-7/shots/new.png')
    expect(paths).toHaveLength(CONTEXT_SCAN_LIMIT + 1)
    expect(trace.named(ESpan.ContextMirror).at(-1)?.fields).toEqual({
      files: CONTEXT_SCAN_LIMIT,
      extra: {
        'mirror.changed': 1,
        'mirror.removed': 0,
        'mirror.capped': true,
        'mirror.remembered': true,
      },
    })
  })

  it('asks the pod once per scan, whatever the number of files', async () => {
    const fs = manyFiles(200)
    const { mirror } = await rig({ fs })
    await mirror.rescanNow()
    const before = fs.scans

    await mirror.rescanNow()

    expect(fs.scans - before).toBe(1)
  })

  it('records the size and result of each rescan', async () => {
    const fs = manyFiles(3)
    const trace = new RecordingTracer()
    const { mirror } = await rig({ fs, trace })
    await mirror.rescanNow()
    removeFile({ fs, path: 'file-0.md' })

    await mirror.rescanNow()

    expect(trace.named(ESpan.ContextMirror).map((span) => span.fields)).toEqual([
      {
        files: 3,
        extra: {
          'mirror.changed': 3,
          'mirror.removed': 0,
          'mirror.capped': false,
          'mirror.remembered': false,
        },
      },
      {
        files: 2,
        extra: {
          'mirror.changed': 0,
          'mirror.removed': 1,
          'mirror.capped': false,
          'mirror.remembered': true,
        },
      },
    ])
  })

  it('keeps the bytes of a file when its duplicate changes before its own upload', async () => {
    const fs = fakeFs()
    putFile({ fs, path: 'a.md', text: 'same' })
    putFile({ fs, path: 'b.md', text: 'same' })
    const { mirror, plane, content } = await rig({ fs })
    const presign = content.presignPut.bind(content)
    let presigned = 0
    content.presignPut = async (args) => {
      presigned += 1
      if (presigned > 1) {
        await until(async () => (await rowsOf({ plane })).length === 1)
        putFile({ fs, path: 'b.md', text: 'different' })
      }
      return presign(args)
    }

    await mirror.rescanNow()

    const rows = await rowsOf({ plane })
    expect(rows.map((row) => row.path)).toEqual(['a.md', 'b.md'])
    for (const row of rows) expect(await content.exists({ hash: row.digest ?? '' })).toBe(true)
    expect(content.puts).toHaveLength(1)
  })

  it('stops starting uploads once it is stopped', async () => {
    const fs = manyFiles(40)
    fs.latencyMs = LATENCY_MS
    const { mirror, announces } = await rig({ fs })
    const rescan = mirror.rescanNow()
    while (fs.digests.length === 0) await settle(1)

    mirror.quiesce()
    await rescan

    expect(fs.digests.length).toBeLessThan(40)
    expect(announces).toEqual([])
  })
})

describe('ContextMirror rescanning', () => {
  it('indexes a file written during the scan before rescanNow resolves', async () => {
    const fs = fakeFs()
    putFile({ fs, path: 'notes.md', text: 'one' })
    const { mirror, plane } = await rig({ fs })
    await mirror.rescanNow()
    let once = true
    fs.onScan = () => {
      if (!once) return
      once = false
      putFile({ fs, path: 'late.md', text: 'two', mtimeMs: 1_700_000_009_000 })
      void mirror.rescanNow()
    }

    await mirror.rescanNow()

    expect((await rowsOf({ plane })).map((row) => row.path)).toEqual(['late.md', 'notes.md'])
  })
})

describe('ContextMirror removing rows', () => {
  it('keeps every row until a scan has read the whole tree', async () => {
    const fs = fakeFs()
    putFile({ fs, path: 'notes.md', text: 'one' })
    putFile({ fs, path: 'locked/kept.md', text: 'two' })
    const { mirror, plane, announces } = await rig({ fs })
    await mirror.rescanNow()
    removeFile({ fs, path: 'locked/kept.md' })
    fs.partialScan = true

    await mirror.rescanNow()

    const paths = (await rowsOf({ plane })).map((row) => row.path)
    expect(paths).toEqual(['locked/kept.md', 'notes.md'])
    fs.partialScan = false

    await mirror.rescanNow()

    expect((await rowsOf({ plane })).map((row) => row.path)).toEqual(['notes.md'])
    expect(announces.at(-1)).toEqual(['locked/kept.md'])
  })

  it('keeps every row and reports no failure when the folder does not exist', async () => {
    const fs = fakeFs()
    putFile({ fs, path: 'notes.md', text: 'one' })
    const trace = new RecordingTracer()
    const { mirror, plane, announces, errors } = await rig({ fs, trace })
    await mirror.rescanNow()
    fs.missing = true

    await mirror.rescanNow()

    expect((await rowsOf({ plane })).map((row) => row.path)).toEqual(['notes.md'])
    expect(announces).toEqual([['notes.md']])
    expect(errors).toEqual([])
    expect(trace.named(ESpan.ContextMirror).at(-1)?.fields).toEqual({
      files: 0,
      extra: { 'mirror.missing': true },
    })
  })
})
