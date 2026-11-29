import { describe, expect, it } from 'bun:test'

import { spawnFileOfText } from '@dltech/atlas-core'

import {
  contextFilesPlacerOf,
  placeContextFiles,
  type ContextFileWrites,
} from '../place-context-files'

const DIRECTORY = '/atlas/home/sessions/s-1/context'
const MARKER = '/atlas/home/sessions/s-1/.context-files-placed'

const PLAN = spawnFileOfText({ path: 'plan.md', text: 'the plan' })

const writesOf = (
  args: { failOn?: string } = {},
): { writes: ContextFileWrites; calls: string[]; written: Record<string, Uint8Array> } => {
  const calls: string[] = []
  const written: Record<string, Uint8Array> = {}
  const writes: ContextFileWrites = {
    exists: async ({ path }) => written[path] !== undefined,
    mkdir: async ({ path }) => {
      calls.push(`mkdir ${path}`)
    },
    writeFile: async ({ path, content }) => {
      if (path === args.failOn) throw new Error('the pod disk is full')
      calls.push(`write ${path}`)
      written[path] = content
    },
  }
  return { writes, calls, written }
}

const textOf = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes)

describe('placeContextFiles', () => {
  it('writes each file at its relative place under the context folder, then the marker', async () => {
    const fake = writesOf()
    const placed = await placeContextFiles({
      files: [PLAN, spawnFileOfText({ path: 'sections/03-auth.md', text: 'the auth section' })],
      directory: DIRECTORY,
      marker: MARKER,
      writes: fake.writes,
    })
    expect(placed).toEqual({ written: 2, refused: [] })
    expect(fake.calls).toEqual([
      `mkdir ${DIRECTORY}`,
      `write ${DIRECTORY}/plan.md`,
      `mkdir ${DIRECTORY}/sections`,
      `write ${DIRECTORY}/sections/03-auth.md`,
      'mkdir /atlas/home/sessions/s-1',
      `write ${MARKER}`,
    ])
    expect(textOf(fake.written[`${DIRECTORY}/plan.md`])).toBe('the plan')
    expect(textOf(fake.written[`${DIRECTORY}/sections/03-auth.md`])).toBe('the auth section')
  })

  it('writes binary bytes exactly', async () => {
    const fake = writesOf()
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x0a])
    await placeContextFiles({
      files: [{ path: 'shot.png', base64: Buffer.from(bytes).toString('base64') }],
      directory: DIRECTORY,
      marker: MARKER,
      writes: fake.writes,
    })
    expect(fake.written[`${DIRECTORY}/shot.png`]).toEqual(bytes)
  })

  it('places once: a second placement leaves the edits the session made since', async () => {
    const fake = writesOf()
    await placeContextFiles({
      files: [PLAN],
      directory: DIRECTORY,
      marker: MARKER,
      writes: fake.writes,
    })
    fake.written[`${DIRECTORY}/plan.md`] = new TextEncoder().encode('the plan, with my decisions')

    const again = await placeContextFiles({
      files: [PLAN],
      directory: DIRECTORY,
      marker: MARKER,
      writes: fake.writes,
    })

    expect(again).toEqual({ written: 0, refused: [] })
    expect(textOf(fake.written[`${DIRECTORY}/plan.md`])).toBe('the plan, with my decisions')
  })

  it('refuses a path that is not a plain relative name, and writes no marker', async () => {
    const fake = writesOf()
    const placed = await placeContextFiles({
      files: [spawnFileOfText({ path: '../outside.md', text: 'outside' })],
      directory: DIRECTORY,
      marker: MARKER,
      writes: fake.writes,
    })
    expect(placed.written).toBe(0)
    expect(placed.refused[0]).toContain('../outside.md')
    expect(fake.calls).toEqual([])
  })

  it('lets a write error out without a marker, so the next prepare places again', async () => {
    const fake = writesOf({ failOn: `${DIRECTORY}/plan.md` })
    await expect(
      placeContextFiles({
        files: [PLAN],
        directory: DIRECTORY,
        marker: MARKER,
        writes: fake.writes,
      }),
    ).rejects.toThrow('the pod disk is full')
    expect(fake.written[MARKER]).toBeUndefined()
  })
})

describe('contextFilesPlacerOf', () => {
  const missing = (): never => {
    throw Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' })
  }

  it('places through the daemon port when the marker is missing', async () => {
    const written: string[] = []
    const place = contextFilesPlacerOf({
      directory: DIRECTORY,
      marker: MARKER,
      port: {
        stat: async () => missing(),
        mkdir: async () => null,
        writeFile: async ({ path }) => {
          written.push(path)
          return null
        },
      },
    })
    const placed = await place({ files: [PLAN] })
    expect(placed).toEqual({ written: 1, refused: [] })
    expect(written).toEqual([`${DIRECTORY}/plan.md`, MARKER])
  })

  it('places nothing when the marker is there', async () => {
    const written: string[] = []
    const place = contextFilesPlacerOf({
      directory: DIRECTORY,
      marker: MARKER,
      port: {
        stat: async () => ({}),
        mkdir: async () => null,
        writeFile: async ({ path }) => {
          written.push(path)
          return null
        },
      },
    })
    expect(await place({ files: [PLAN] })).toEqual({ written: 0, refused: [] })
    expect(written).toEqual([])
  })

  it('fails rather than places again when the marker cannot be checked', async () => {
    const place = contextFilesPlacerOf({
      directory: DIRECTORY,
      marker: MARKER,
      port: {
        stat: async () => {
          throw new Error('the daemon link dropped')
        },
        mkdir: async () => null,
        writeFile: async () => null,
      },
    })
    await expect(place({ files: [PLAN] })).rejects.toThrow('the daemon link dropped')
  })
})
