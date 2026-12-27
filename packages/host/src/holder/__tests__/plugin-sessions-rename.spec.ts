import { describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { EEffort } from '@dltech/atlas-core'

import { podSessionsOf } from '../plugin-sessions'

const T0 = '2026-12-27T10:00:00.000Z'
const MODEL = { ref: { providerId: 'openai', modelId: 'gpt-5' }, effort: EEffort.High, fast: true }

const rig = async () => {
  const plane = new ControlPlane({
    store: new InMemoryControlStore({ clock: () => T0 }),
    clock: () => T0,
  })
  for (const id of ['1', '2']) {
    await plane.createSession({
      sessionId: `s${id}`,
      mainThreadId: `t${id}`,
      userId: 'u1',
      projectId: 'p1',
      title: 'Linear Backlog Triage',
    })
  }
  const titleOf = async (sessionId: string) => (await plane.readSession({ sessionId }))?.title
  const sessions = podSessionsOf({ plane, sessionId: 's1', model: () => MODEL })
  return { sessions, titleOf }
}

describe('podSessionsOf rename', () => {
  it('renames the calling session and no other', async () => {
    const { sessions, titleOf } = await rig()

    await sessions.rename({ title: 'Session Rename Tool' })

    expect(await titleOf('s1')).toBe('Session Rename Tool')
    expect(await titleOf('s2')).toBe('Linear Backlog Triage')
  })

  it('throws the reason of a refused title and keeps the name', async () => {
    const { sessions, titleOf } = await rig()

    const refused = sessions.rename({ title: 'x'.repeat(201) })

    await expect(refused).rejects.toThrow('A session name is at most 200 characters')
    expect(await titleOf('s1')).toBe('Linear Backlog Triage')
  })
})
