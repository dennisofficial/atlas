import { toThreadId } from '@dltech/atlas-core'
import type { BootNotice } from '@dltech/atlas-host'
import { describe, expect, it } from 'bun:test'

import { routineFolderHooksOf } from '../hooks'

const MAIN = toThreadId('main')
const NOTICE: BootNotice = { slot: 'routine-notes', content: 'use bun' }

const hooksOf = (args: { ready?: boolean } = {}) => {
  const calls: string[] = []
  const hooks = routineFolderHooksOf({
    folder: {
      pullForTurn: async () => {
        calls.push('pull')
        return [NOTICE]
      },
      save: async () => {
        calls.push('save')
      },
    },
    mainThreadId: MAIN,
    podReady: () => args.ready ?? true,
  })
  const before = hooks.beforeTurn?.[0]
  const after = hooks.afterTurn?.[0]
  if (before?.prepare === undefined || after === undefined) throw new Error('a hook is missing')
  return { calls, prepare: before.prepare, after }
}

const turnOf = (threadId = MAIN) => ({ threadId, projectDirectory: '/work' })

describe('routineFolderHooksOf', () => {
  it('starts one pull while the other hooks run, and hands over the notes', async () => {
    const { calls, prepare } = hooksOf()
    const run = prepare(turnOf())
    expect(calls).toEqual(['pull'])
    const outcome = await run(turnOf())
    expect(outcome.drafts).toMatchObject([{ type: 'context-loaded', content: 'use bun' }])
    expect(calls).toEqual(['pull'])
  })

  it('saves at the end of a turn and waits for the answer', async () => {
    const { calls, after } = hooksOf()
    expect(after.awaited).toBe(true)
    expect(await after.run({ threadId: MAIN })).toEqual({})
    expect(calls).toEqual(['save'])
  })

  it('leaves the turns of sub-agents alone', async () => {
    const { calls, prepare, after } = hooksOf()
    const child = toThreadId('child')
    expect(await prepare(turnOf(child))(turnOf(child))).toEqual({})
    await after.run({ threadId: child })
    expect(calls).toEqual([])
  })

  it('does not make a turn wait for a sandbox that is still waking', async () => {
    const { calls, prepare } = hooksOf({ ready: false })
    expect(await prepare(turnOf())(turnOf())).toEqual({})
    expect(calls).toEqual([])
  })
})
