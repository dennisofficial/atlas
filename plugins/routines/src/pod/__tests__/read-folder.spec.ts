import {
  ECallFailure,
  ECallStatus,
  FOLDER_NOTES_MAX_BYTES,
  type CallOp,
  type CallResult,
  type FolderCopyResult,
} from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { FOLDER_ACCESS, fakeRoutines, invoke, rig, textOf } from './support'

const COPY: FolderCopyResult = {
  files: [
    { path: 'NOTES.md', size: 12 },
    { path: 'clips/demo.mp4', size: 104_857_600 },
  ],
  problems: [],
  notes: 'the notebook',
}

const copied = (value: FolderCopyResult): CallResult => ({
  status: ECallStatus.Ok,
  op: 'folder.copy',
  value,
})

const readFolder = async (
  args: { answer?: CallResult; routineId?: string; ownRoutineId?: string; home?: string } = {},
) => {
  const ops: CallOp[] = []
  const routines = fakeRoutines(
    args.ownRoutineId === undefined ? {} : { ownRoutineId: args.ownRoutineId },
  )
  const ctx = {
    ...rig(routines.port).ctx,
    env: async (): Promise<Record<string, string>> =>
      args.home === undefined ? {} : { ATLAS_HOME: args.home },
    call: async (op: CallOp): Promise<CallResult> => {
      ops.push(op)
      return args.answer ?? copied(COPY)
    },
  }
  const outcome = await invoke({
    ctx,
    input: { action: 'read_folder', routineId: args.routineId ?? 'r1' },
  })
  return { outcome, text: textOf(outcome), ops }
}

describe('routine read_folder', () => {
  it('copies the folder beside the home and names its files, sizes and notes', async () => {
    const { outcome, text, ops } = await readFolder({ home: '/tmp/home' })

    expect(outcome.ok).toBe(true)
    expect(ops).toEqual([
      { op: 'folder.copy', root: '/tmp/home/routine-copies/r1', access: FOLDER_ACCESS },
    ])
    expect(text).toContain('/tmp/home/routine-copies/r1')
    expect(text).toContain('never uploaded')
    expect(text).toContain('clips/demo.mp4  104857600 bytes')
    expect(text).toContain('the notebook')
    expect(JSON.stringify(outcome)).not.toContain('session-token')
    expect(JSON.stringify(outcome)).not.toContain('derived-secret')
  })

  it('uses the sandbox home when the session names none', async () => {
    const { ops } = await readFolder()

    expect(ops[0]).toMatchObject({ root: '/atlas/home/routine-copies/r1' })
  })

  it('points a run at its own folder and copies nothing', async () => {
    const { text, ops } = await readFolder({ ownRoutineId: 'r1' })

    expect(ops).toEqual([])
    expect(text).toContain('$ATLAS_ROUTINE_DIR')
  })

  it('says that a folder is empty', async () => {
    const { outcome, text } = await readFolder({
      answer: copied({ files: [], problems: [], notes: null }),
    })

    expect(outcome.ok).toBe(true)
    expect(text).toContain('empty')
  })

  it('answers a routine outside the project as one that does not exist', async () => {
    const { outcome, text, ops } = await readFolder({ routineId: 'elsewhere' })

    expect(outcome.ok).toBe(false)
    expect(text).toBe('routine not found: elsewhere')
    expect(ops).toEqual([])
  })

  it('names the files that could not be copied', async () => {
    const { text } = await readFolder({
      answer: copied({ ...COPY, problems: [{ path: 'big.bin', reason: 'answered 503' }] }),
    })

    expect(text).toContain('big.bin: answered 503')
  })

  it('bounds a long file list and says how much is left out', async () => {
    const files = Array.from({ length: 450 }, (_, index) => ({ path: `f${index}`, size: 1 }))
    const { outcome, text } = await readFolder({
      answer: copied({ files, problems: [], notes: null }),
    })

    expect(text).toContain('450 files')
    expect(text).toContain('and 250 more')
    expect(text).not.toContain('f449 ')
    expect(outcome.ok && JSON.stringify(outcome.output)).not.toContain('"f449"')
  })

  it('says when the notes are cut', async () => {
    const { text } = await readFolder({
      answer: copied({
        files: [{ path: 'NOTES.md', size: FOLDER_NOTES_MAX_BYTES + 1 }],
        problems: [],
        notes: 'start of the notes',
      }),
    })

    expect(text).toContain('NOTES.md is cut')
  })

  it('tells a sandbox with an older daemon what to do', async () => {
    const { outcome, text } = await readFolder({
      answer: {
        status: ECallStatus.Failed,
        op: 'folder.copy',
        error: {
          code: ECallFailure.Internal,
          message: 'invalid-frame: this daemon cannot run folder.copy: Invalid input',
        },
      },
    })

    expect(outcome.ok).toBe(false)
    expect(text).toContain('older Atlas daemon')
  })

  it('passes on why the copy failed', async () => {
    const { outcome, text } = await readFolder({
      answer: {
        status: ECallStatus.Failed,
        op: 'folder.copy',
        error: { code: ECallFailure.Internal, message: 'listing the folder answered 403' },
      },
    })

    expect(outcome.ok).toBe(false)
    expect(text).toContain('listing the folder answered 403')
  })

  it('needs a routineId', async () => {
    const outcome = await invoke({ ctx: rig().ctx, input: { action: 'read_folder' } })

    expect(textOf(outcome)).toContain('action "read_folder" needs routineId')
  })
})
