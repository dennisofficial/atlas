import { EBacklogState, toThreadId, type Event, type HookOutcome } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { routineBacklogHooksOf, type RoutineBacklog } from '../routine-backlog'

const MAIN = toThreadId('main')
const RUN = { routineId: 'rt_1', snapshot: 'run-1', hasKpis: false }

const turnOf = (threadId = MAIN) => ({ threadId, projectDirectory: '/work' })

const harnessOf = (
  args: {
    open?: number | (() => Promise<number>)
    run?: typeof RUN | undefined
    projectId?: string | null
  } = {},
) => {
  const asked: Parameters<RoutineBacklog['list']>[0][] = []
  const logged: string[] = []
  const { open = 1 } = args
  const hooks = routineBacklogHooksOf({
    run: 'run' in args ? args.run : RUN,
    userId: 'user-1',
    projectId: args.projectId === undefined ? 'proj-1' : args.projectId,
    mainThreadId: MAIN,
    backlog: {
      list: async (request) => {
        asked.push(request)
        const total = typeof open === 'number' ? open : await open()
        return { items: [], total }
      },
    },
    log: { warn: ({ message }) => logged.push(message) },
  })
  const hook = hooks.beforeTurn?.[0]
  const run = async (threadId = MAIN) => await hook?.run(turnOf(threadId))
  return { asked, logged, hook, run }
}

const contentOf = (outcome: HookOutcome | undefined): string | undefined =>
  (outcome?.drafts?.[0] as Extract<Event, { type: 'context-loaded' }> | undefined)?.content

describe('routineBacklogHooksOf', () => {
  it('tells a run that open items wait for its routine, without naming them', async () => {
    const { asked, run } = harnessOf({ open: 3 })

    const outcome = await run()

    expect(outcome?.drafts).toMatchObject([{ type: 'context-loaded', slot: 'routine-backlog' }])
    expect(contentOf(outcome)).toContain('`backlog` action `list`')
    expect(asked).toEqual([
      { userId: 'user-1', projectId: 'proj-1', routineId: 'rt_1', states: [EBacklogState.Found] },
    ])
  })

  it('says the same words for one item and for many, so they are sent once', async () => {
    expect(contentOf(await harnessOf({ open: 1 }).run())).toBe(
      contentOf(await harnessOf({ open: 7 }).run()),
    )
  })

  it('takes the line back when nothing waits', async () => {
    expect(contentOf(await harnessOf({ open: 0 }).run())).toBe('')
  })

  it('adds nothing to a session that no routine started', () => {
    expect(harnessOf({ run: undefined }).hook).toBeUndefined()
    expect(harnessOf({ projectId: null }).hook).toBeUndefined()
  })

  it('leaves the turns of sub-agents alone', async () => {
    const { asked, run } = harnessOf()

    expect(await run(toThreadId('child'))).toEqual({})
    expect(asked).toEqual([])
  })

  it('lets the turn go on when the backlog cannot be read', async () => {
    const { logged, run } = harnessOf({
      open: async () => {
        throw new Error('no database')
      },
    })

    expect(await run()).toEqual({})
    expect(logged).toHaveLength(1)
  })
})
