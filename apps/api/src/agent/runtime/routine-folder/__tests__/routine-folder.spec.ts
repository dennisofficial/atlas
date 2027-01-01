import { CallInterruptedError } from '@dltech/atlas-core'
import type { FolderSyncResult } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { RoutineFolder, type FolderCall } from '../routine-folder'

const CLEAN: FolderSyncResult = {
  pulled: true,
  failure: null,
  conflicts: [],
  unsaved: [],
  notes: null,
}
const CONFLICT: FolderSyncResult = {
  ...CLEAN,
  conflicts: [{ path: 'NOTES.md', other: 'NOTES.other-run-abcdef01.md' }],
}

const folderOf = (answers: readonly (FolderSyncResult | Error)[]) => {
  const asked: FolderCall[] = []
  let time = 0
  const folder = new RoutineFolder({
    routineId: 'r1',
    now: () => time,
    ask: async (call) => {
      const answer = answers[asked.length] ?? CLEAN
      asked.push(call)
      if (answer instanceof Error) throw answer
      return answer
    },
  })
  const pass = (ms: number): void => {
    time += ms
  }
  return { folder, asked, pass }
}

const textOf = (notices: readonly { content: string }[]): string =>
  notices.map(({ content }) => content).join('')

describe('RoutineFolder', () => {
  it('uses the pull of the prepare for the first turn, and pulls again later', async () => {
    const { folder, asked, pass } = folderOf([CLEAN, CLEAN])
    await folder.pull()
    await folder.pullForTurn()
    expect(asked).toHaveLength(1)
    pass(10_000)
    await folder.pullForTurn()
    expect(asked).toHaveLength(2)
  })

  it('does not hide a conflict that the end of a fast turn found', async () => {
    const { folder } = folderOf([CLEAN, CONFLICT, CONFLICT])
    expect(textOf(await folder.pull())).toBe('')
    await folder.save()
    expect(textOf(await folder.pullForTurn())).toContain('NOTES.other-run-abcdef01.md')
  })

  it('asks again when the daemon restarted during the call', async () => {
    const lost = new CallInterruptedError({ message: 'restart', modelMessage: 'restart' })
    const { folder, asked } = folderOf([lost, CLEAN])
    expect(textOf(await folder.pull())).toBe('')
    expect(asked).toHaveLength(2)
  })

  it('tells the agent when the pod did not answer, and lets the turn go on', async () => {
    const { folder } = folderOf([new Error('the link is down')])
    expect(textOf(await folder.pull())).toContain('the link is down')
  })
})
