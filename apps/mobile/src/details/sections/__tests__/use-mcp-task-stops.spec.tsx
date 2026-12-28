import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, useState } from 'react'

type TStopInput = { sessionId: string; taskId: string }

const stopCalls: TStopInput[] = []
let stopFails = false
let releases: (() => void)[] = []
let api: unknown

const releaseStops = () => {
  const waiting = releases
  releases = []
  for (const release of waiting) release()
}

const stopApi = {
  sessions: {
    stopMcpTask: {
      mutate: async (input: TStopInput) => {
        stopCalls.push(input)
        if (stopFails) throw new Error('the server refused')
        await new Promise<void>((release) => releases.push(release))
        return { stopped: true }
      },
    },
  },
}

mock.module('../../../auth/auth-provider', () => ({
  useAuth: () => ({ api }),
}))

const { EMcpTaskStop, MCP_TASK_STOP_FAILED } = await import('@dltech/atlas-session-details')
const { useMcpTaskStops } = await import('../use-mcp-task-stops')

type TProbe = ReturnType<typeof useMcpTaskStops> & {
  setTasks: (taskIds: string[]) => void
}

const mounted = async (taskIds: string[]) => {
  const { createRoot } = await import('react-dom/client')
  let current: TProbe | null = null

  const ProbeView = () => {
    const [ids, setIds] = useState(taskIds)
    const stops = useMcpTaskStops({ sessionId: 'ses_1', taskIds: ids })
    current = { ...stops, setTasks: setIds }
    return null
  }

  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => {
    root.render(<ProbeView />)
  })
  await act(async () => undefined)

  const viewOf = (): TProbe => {
    if (current === null) throw new Error('the stop hook is not rendered')
    return current
  }

  return {
    view: viewOf,
    press: async (taskId: string) => {
      await act(async () => {
        void viewOf().stop(taskId)
      })
      await act(async () => undefined)
    },
    answer: async () => {
      await act(async () => {
        releaseStops()
      })
      await act(async () => undefined)
    },
    setTasks: async (ids: string[]) => {
      await act(async () => {
        viewOf().setTasks(ids)
      })
      await act(async () => undefined)
    },
    unmount: async () => {
      await act(async () => root.unmount())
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

beforeEach(() => {
  stopCalls.length = 0
  releases = []
  stopFails = false
  api = stopApi
})

describe('useMcpTaskStops', () => {
  it('shows Stopping at once and sends the task id', async () => {
    const probe = await mounted(['task_1'])
    expect(probe.view().stateOf('task_1')).toBe(EMcpTaskStop.Idle)
    await probe.press('task_1')
    expect(probe.view().stateOf('task_1')).toBe(EMcpTaskStop.Stopping)
    expect(stopCalls).toEqual([{ sessionId: 'ses_1', taskId: 'task_1' }])
    await probe.unmount()
  })

  it('keeps Stopping after the call answers, so the row does not blink back', async () => {
    const probe = await mounted(['task_1'])
    await probe.press('task_1')
    await probe.answer()
    expect(probe.view().stateOf('task_1')).toBe(EMcpTaskStop.Stopping)
    await probe.unmount()
  })

  it('reports the failure and offers Stop again when the call throws', async () => {
    stopFails = true
    const probe = await mounted(['task_1'])
    await probe.press('task_1')
    expect(probe.view().stateOf('task_1')).toBe(EMcpTaskStop.Failed)
    const { mcpTaskStopViewOf } = await import('@dltech/atlas-session-details')
    expect(mcpTaskStopViewOf(probe.view().stateOf('task_1'))).toEqual({
      label: 'Stop',
      note: MCP_TASK_STOP_FAILED,
      busy: false,
      repeat: true,
    })
    await probe.unmount()
  })

  it('forgets a task once it leaves the open list', async () => {
    const probe = await mounted(['task_1', 'task_2'])
    await probe.press('task_1')
    await probe.setTasks(['task_2'])
    expect(probe.view().stateOf('task_1')).toBe(EMcpTaskStop.Idle)
    await probe.unmount()
  })

  it('sends nothing while the api is not ready', async () => {
    api = undefined
    const probe = await mounted(['task_1'])
    await probe.press('task_1')
    expect(stopCalls).toEqual([])
    expect(probe.view().stateOf('task_1')).toBe(EMcpTaskStop.Idle)
    await probe.unmount()
  })
})
