import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { ECallFailure, ECallStatus, type CallOp, type OpName } from '@dltech/atlas-protocol'
import { deadlineMessage, invokeOp, type RegisteredOp } from '@dltech/atlas-protocol/engine'

import { FILE_READ_DEADLINE_MS, filesGroup } from '..'

const DEADLINE_MS = 300

const opsOf = (deadlineMs?: number): Map<OpName, RegisteredOp> => {
  const group = filesGroup({
    env: process.env,
    home: tmpdir(),
    ...(deadlineMs === undefined ? {} : { fileReadDeadlineMs: deadlineMs }),
  })({ publish: () => {} })
  return new Map(group.ops.map((registered) => [registered.op, registered]))
}

const ripgrepRunning = (path: string): boolean => {
  try {
    return execFileSync('pgrep', ['-f', path]).toString().trim() !== ''
  } catch {
    return false
  }
}

const invoke = async (args: { ops: Map<OpName, RegisteredOp>; op: CallOp }) => {
  const handler = args.ops.get(args.op.op)
  if (handler === undefined) throw new Error(`no ${args.op.op} op`)
  return await invokeOp({
    handler,
    op: args.op,
    ctx: { key: 'k', signal: new AbortController().signal, output: () => {}, publish: () => {} },
  })
}

describe('file read deadline', () => {
  let root = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'read-deadline-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('stops a grep whose ripgrep never exits and reports why', async () => {
    const pipe = join(root, 'never-written')
    execFileSync('mkfifo', [pipe])

    const result = await invoke({
      ops: opsOf(DEADLINE_MS),
      op: { op: 'grep', pattern: 'x', path: pipe },
    })

    expect(result).toEqual({
      status: ECallStatus.Failed,
      op: 'grep',
      error: {
        code: ECallFailure.Internal,
        message: deadlineMessage({ op: 'grep', deadlineMs: DEADLINE_MS }),
      },
    })
    for (let attempt = 0; attempt < 100 && ripgrepRunning(pipe); attempt++) await Bun.sleep(50)
    expect(ripgrepRunning(pipe)).toBe(false)
  })

  it('gives every read-only file op the default deadline', () => {
    const ops = opsOf()
    const readOnly: OpName[] = [
      'stat',
      'readLink',
      'readFile',
      'readBytes',
      'readTextForEdit',
      'readDirectory',
      'glob',
      'searchFiles',
      'grep',
    ]

    for (const name of readOnly) expect(ops.get(name)?.deadlineMs).toBe(FILE_READ_DEADLINE_MS)
  })
})
