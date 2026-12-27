import { describe, expect, it } from 'bun:test'

import { fakeSessions, invoke, rig, textOf } from './sessions-rig'

const rename = async (args: { input: unknown; refusal?: string }) => {
  const { port, calls } = fakeSessions()
  const refusal = args.refusal
  const sessions =
    refusal === undefined
      ? port
      : {
          ...port,
          rename: async () => {
            throw new Error(refusal)
          },
        }
  const outcome = await invoke({
    ctx: rig(sessions).ctx,
    name: 'rename_session',
    input: args.input,
  })
  return { outcome, calls }
}

describe('rename_session', () => {
  it('renames this session with the trimmed title and reports the name', async () => {
    const { outcome, calls } = await rename({ input: { title: '  Session Rename Tool  ' } })

    expect(calls).toEqual([{ method: 'rename', args: { title: 'Session Rename Tool' } }])
    expect(outcome).toEqual({
      ok: true,
      output: { name: 'Session Rename Tool' },
      modelText: 'Renamed this session to "Session Rename Tool".',
    })
  })

  it('refuses a blank title', async () => {
    const { outcome, calls } = await rename({ input: { title: '   ' } })

    expect(outcome.ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('refuses to name another session', async () => {
    const { outcome, calls } = await rename({ input: { title: 'Mine', sessionId: 'p1' } })

    expect(outcome.ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('returns the reason when the rename is refused', async () => {
    const { outcome } = await rename({
      input: { title: 'Long' },
      refusal: 'A session name is at most 200 characters',
    })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toBe('A session name is at most 200 characters')
  })
})
