import { EBacklogState, ESessionStatus } from '@dltech/atlas-core'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode, useEffect } from 'react'

import { DECISION, itemOf } from '../../backlog/__tests__/backlog-fixtures'
import { mockSettingsParts } from '../../settings/__tests__/settings-parts-mock'
import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'
import { api, AT, baseRoutine, resetWorld, runOf, sentTo, world } from './routine-screen-world'

const titles: string[] = []
const listedAbove: (readonly number[])[] = []
const kpiProps: { kpis: unknown }[] = []
const confirms: { title: string; confirm: (() => void) | undefined }[] = []

const nothing = () => null
const box = ({ children }: { children?: ReactNode }) => createElement('div', null, children)
const button = ({ label, onPress }: { label: string; onPress: () => void }) =>
  createElement('button', { type: 'button', onClick: onPress }, label)

mock.module('react-native', () => ({
  ...reactNativeMock(),
  Alert: {
    alert: (title: string, _message?: string, buttons?: { onPress?: () => void }[]) =>
      void confirms.push({ title, confirm: buttons?.at(-1)?.onPress }),
  },
}))
mock.module('lucide-react-native', lucideNativeMock)
mock.module('@dltech/atlas-ui-native', () => ({
  ...uiNativeMock(),
  Button: button,
  Card: box,
  CardList: box,
  CardRow: box,
}))
mock.module('expo-router', () => ({
  ...expoRouterMock(),
  Stack: {
    Screen: ({ options }: { options: { title?: string } }) => {
      titles.push(options.title ?? '')
      return null
    },
  },
  useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
}))

mock.module('../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const PROJECTS = [{ id: 'p1', name: 'Harbor', createdAt: AT, additionalRepos: [] }]

mock.module('../../sessions/load-sessions', () => ({
  loadSessions: async () => ({ projects: PROJECTS, sessions: [] }),
  loadProjects: async () => PROJECTS,
}))

const { backlogApi } = await import('../../backlog/backlog-api')

const backlogClient = backlogApi({ api })

mock.module('../../backlog/use-backlog-client', () => ({
  useBacklogClient: () => backlogClient,
}))
mock.module('../../backlog/routine-backlog', () => ({
  RoutineBacklog: nothing,
  RoutineBacklogView: ({ listedAbove: above = [] }: { listedAbove?: readonly number[] }) => {
    listedAbove.push(above)
    return null
  },
}))
mock.module('../routine-kpi-section', () => ({
  RoutineKpiSection: ({ kpis }: { kpis: unknown }) => {
    kpiProps.push({ kpis })
    return null
  },
}))
mock.module('../../composer/use-models', () => ({
  useModels: () => ({ models: [], ready: true, failed: false }),
}))
mock.module('../use-routine-run-watch', () => ({ useRoutineRunWatch: () => null }))
mock.module('../../routine-parts/use-visit', () => ({ useVisit: () => ({ since: null }) }))
const restoreSettingsParts = await mockSettingsParts({
  ActionRow: button,
  NavRow: nothing,
  Section: box,
  StatusRows: nothing,
})
mock.module('../../layout/tab-scroll', () => ({ TabScroll: box }))
mock.module('../../layout/use-content-width', () => ({ useContentWidth: () => 390 }))
mock.module('../../navigation/header-options', () => ({
  pushedHeaderOptionsOf: ({ title }: { title: string }) => ({ title }),
}))

const { RoutineDetailScreen } = await import('../routine-detail-screen')

const settle = async () => {
  for (let turn = 0; turn < 5; turn += 1) {
    await act(async () => void (await new Promise<void>((done) => setTimeout(done, 0))))
  }
}

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(<RoutineDetailScreen routineId="rt-1" />))
  await settle()
  const buttonOf = (words: string) =>
    [...host.querySelectorAll('button')].find(
      (node) => (node.getAttribute('aria-label') ?? node.textContent) === words,
    ) ?? null
  return {
    text: () => host.textContent ?? '',
    offers: (words: string) => buttonOf(words) !== null,
    press: async (words: string) => {
      const found = buttonOf(words)
      if (found === null) throw new Error(`no button ${words}`)
      await act(async () => found.click())
      await settle()
    },
    pressBeforeRendering: async (...words: string[]) => {
      await act(async () => {
        for (const word of words) buttonOf(word)?.click()
      })
      await settle()
    },
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  restoreSettingsParts()
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  resetWorld()
  for (const records of [titles, listedAbove, kpiProps, confirms]) records.length = 0
})

describe('the routine screen', () => {
  it('names the project in the bar and the schedule under the name', async () => {
    const screen = await mounted()
    expect(titles.at(-1)).toBe('Routines · Harbor')
    expect(screen.text()).toContain('Dependency audit')
    expect(screen.text()).toContain('Every day at 09:00 · UTC')
    expect(screen.offers('Edit')).toBe(true)
    expect(screen.offers('Run now')).toBe(true)
    expect(screen.offers('Pause')).toBe(true)
    await screen.unmount()
  })

  it('says a run waits for the operator', async () => {
    world.runs = [runOf({ state: ESessionStatus.WaitingForOperator })]
    const screen = await mounted()
    expect(screen.text()).toContain('Dependency audit is waiting for you')
    expect(screen.text()).toContain('Waiting for you')
    expect(screen.offers('Open session')).toBe(true)
    await screen.unmount()
  })

  it('gives the reason of a failed run and retries it', async () => {
    world.runs = [runOf({ outcome: 'failed', reason: 'The registry timed out.', state: null })]
    const screen = await mounted()
    expect(screen.text()).toContain('Dependency audit failed at 08:00')
    expect(screen.text()).toContain('The registry timed out.')
    await screen.press('Retry run')
    expect(sentTo('routines.runNow')).toEqual([{ routineId: 'rt-1' }])
    await screen.unmount()
  })

  it('starts one run for two quick taps, of Run now or Retry run', async () => {
    world.runs = [runOf({ outcome: 'failed', reason: 'The registry timed out.', state: null })]
    const screen = await mounted()
    await screen.pressBeforeRendering('Run now', 'Run now', 'Retry run')
    expect(sentTo('routines.runNow')).toEqual([{ routineId: 'rt-1' }])
    await screen.unmount()
  })

  it('resumes a paused routine from its card', async () => {
    world.routine = { ...baseRoutine, enabled: false }
    const screen = await mounted()
    expect(screen.text()).toContain('Routine is paused')
    expect(screen.offers('Pause')).toBe(false)
    await screen.press('Resume')
    expect(sentTo('routines.update')).toEqual([{ routineId: 'rt-1', enabled: true }])
    await screen.unmount()
  })

  it('keeps one way to resume a paused routine whose last run failed', async () => {
    world.routine = { ...baseRoutine, enabled: false }
    world.runs = [runOf({ outcome: 'failed', reason: 'The registry timed out.', state: null })]
    const screen = await mounted()
    expect(screen.text()).toContain('Dependency audit failed at 08:00')
    await screen.press('Resume')
    expect(sentTo('routines.update')).toEqual([{ routineId: 'rt-1', enabled: true }])
    await screen.unmount()
  })

  it('offers the schedule of a finished one-time routine, and no pause', async () => {
    world.routine = { ...baseRoutine, once: true, enabled: false, nextRunAt: AT }
    const screen = await mounted()
    expect(screen.text()).toContain('This one-time routine is finished')
    expect(screen.offers('Edit schedule')).toBe(true)
    expect(screen.offers('Resume')).toBe(false)
    expect(screen.offers('Pause')).toBe(false)
    await screen.unmount()
  })

  it('lists what shipped', async () => {
    world.shipped = [
      itemOf({
        number: 7,
        title: 'Cached the downloads',
        state: EBacklogState.Shipped,
        closedAt: new Date().toISOString(),
      }),
    ]
    const screen = await mounted()
    expect(screen.text()).toContain('Shipped in the last 7 days')
    expect(screen.text()).toContain('Cached the downloads')
    await screen.unmount()
  })

  it('says nothing about shipped work on a server without that list', async () => {
    world.shippedRefusal = 'No procedure found on path "backlog.list"'
    const screen = await mounted()
    expect(screen.text()).not.toContain('Shipped in the last 7 days')
    expect(screen.text()).not.toContain('could not be refreshed')
    await screen.unmount()
  })

  it('says so when what shipped could not be loaded', async () => {
    world.shippedRefusal = 'Project p1 was not found'
    const screen = await mounted()
    expect(screen.text()).toContain('This page could not be refreshed.')
    await screen.unmount()
  })

  it('lists the decisions above and keeps them out of the backlog below', async () => {
    world.open = [itemOf({ number: 4, state: EBacklogState.NeedsDecision, decision: DECISION })]
    const screen = await mounted()
    expect(screen.text()).toContain('1 decision waiting')
    expect(screen.text()).toContain('Keep the old column?')
    expect(listedAbove.at(-1)).toEqual([4])
    await screen.unmount()
  })

  it('keeps the prompt and the facts behind one row', async () => {
    const screen = await mounted()
    expect(screen.text()).not.toContain('Find unused packages.')
    await screen.press('Prompt and details')
    for (const words of [
      'Find unused packages.',
      'Publishes as',
      'Atlas bot',
      'Model',
      'Next run',
      'Harbor',
    ]) {
      expect(screen.text()).toContain(words)
    }
    await screen.unmount()
  })

  it('asks before it deletes the routine', async () => {
    const screen = await mounted()
    await screen.press('Delete routine')
    expect(confirms.at(-1)?.title).toBe('Delete Dependency audit?')
    expect(sentTo('routines.remove')).toEqual([])
    await act(async () => confirms.at(-1)?.confirm?.())
    await settle()
    expect(sentTo('routines.remove')).toEqual([{ routineId: 'rt-1' }])
    await screen.unmount()
  })

  it('says how many KPIs it can track when it has none', async () => {
    const screen = await mounted()
    expect(screen.text()).toContain('No readings yet. The routine can track up to three KPIs.')
    await screen.unmount()
  })

  it('leaves the KPIs out when the server is older than them', async () => {
    world.routine = { ...baseRoutine, kpis: undefined }
    const screen = await mounted()
    expect(screen.text()).not.toContain('KPIs')
    expect(kpiProps).toEqual([])
    await screen.unmount()
  })
})
