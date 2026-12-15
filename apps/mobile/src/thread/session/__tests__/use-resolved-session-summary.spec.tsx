import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { SessionSummary } from '@dltech/atlas-protocol'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

type Input = { sessionId: string }

const asked: Input[] = []
let release: Map<string, () => void> = new Map()

const summaryOf = (sessionId: string): SessionSummary => ({
  sessionId,
  projectId: 'atlas',
  title: sessionId,
  naming: false,
  mainThreadId: 'thr',
  createdAt: '2026-12-14T20:00:00.000Z',
  updatedAt: '2026-12-14T21:00:00.000Z',
  archivedAt: '2026-12-01T09:15:00.000Z',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
})

const MISSING = 'ses_missing'
const BROKEN = 'ses_broken'

const api = {
  sessions: {
    list: {
      query: (input: Input) =>
        new Promise<{ sessions: SessionSummary[] }>((resolve, reject) => {
          asked.push(input)
          release.set(input.sessionId, () => {
            if (input.sessionId === MISSING) {
              resolve({ sessions: [] })
              return
            }
            if (input.sessionId === BROKEN) {
              reject(new Error('offline'))
              return
            }
            resolve({ sessions: [summaryOf(input.sessionId)] })
          })
        }),
    },
  },
}

mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const { ESummaryState, useResolvedSessionSummary } = await import('../use-resolved-session-summary')

const mount = async (sessionId: string) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  let control: ReturnType<typeof useResolvedSessionSummary> | undefined
  let shown = sessionId

  const Probe = ({ id }: { id: string }) => {
    control = useResolvedSessionSummary({ api, sessionId: id, needed: true })
    return null
  }

  await act(async () => root.render(<Probe id={shown} />))

  return {
    control: () => {
      if (control === undefined) throw new Error('the resolved summary hook is not rendered')
      return control
    },
    switchTo: async (id: string) => {
      shown = id
      await act(async () => root.render(<Probe id={shown} />))
    },
    answer: async (id: string) => {
      release.get(id)?.()
      await act(async () => undefined)
    },
    run: async (handler: () => void) => {
      await act(async () => {
        handler()
      })
    },
    unmount: async () => {
      await act(async () => root.unmount())
      container.remove()
    },
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  asked.length = 0
  release = new Map()
})

describe('useResolvedSessionSummary', () => {
  it('resolves a summary the feed does not carry', async () => {
    const mounted = await mount('ses_a')
    expect(mounted.control().state).toBe(ESummaryState.Resolving)
    await mounted.answer('ses_a')
    expect(mounted.control().summary?.sessionId).toBe('ses_a')
    expect(mounted.control().state).toBe(ESummaryState.Known)
    await mounted.unmount()
  })

  it('drops the previous summary the moment the session changes', async () => {
    const mounted = await mount('ses_a')
    await mounted.answer('ses_a')
    await mounted.switchTo('ses_b')
    expect(mounted.control().summary).toBe(undefined)
    expect(mounted.control().state).toBe(ESummaryState.Resolving)
    await mounted.answer('ses_b')
    expect(mounted.control().summary?.sessionId).toBe('ses_b')
    await mounted.unmount()
  })

  it('ignores a late answer for the session it left', async () => {
    const mounted = await mount('ses_a')
    await mounted.switchTo('ses_b')
    await mounted.answer('ses_a')
    expect(mounted.control().summary).toBe(undefined)
    expect(mounted.control().state).toBe(ESummaryState.Resolving)
    await mounted.answer('ses_b')
    expect(mounted.control().summary?.sessionId).toBe('ses_b')
    await mounted.unmount()
  })

  it('reports a session the server does not know as missing, and retries on demand', async () => {
    const mounted = await mount(MISSING)
    await mounted.answer(MISSING)
    expect(mounted.control().summary).toBe(undefined)
    expect(mounted.control().state).toBe(ESummaryState.Missing)

    await mounted.run(() => mounted.control().retry())
    expect(asked.filter((input) => input.sessionId === MISSING)).toHaveLength(2)
    await mounted.answer(MISSING)
    expect(mounted.control().state).toBe(ESummaryState.Missing)
    await mounted.unmount()
  })

  it('reports a failed lookup as missing rather than as an active session', async () => {
    const mounted = await mount(BROKEN)
    await mounted.answer(BROKEN)
    expect(mounted.control().state).toBe(ESummaryState.Missing)
    await mounted.unmount()
  })
})
