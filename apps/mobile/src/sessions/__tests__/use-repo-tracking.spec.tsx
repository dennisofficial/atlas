import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { ERepoTracking, pollingNoticeOf } from '@dltech/atlas-core'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode, useState } from 'react'

import { reactNativeMock } from '../../thread/__tests__/react-native-mock'

const appStateListeners = new Set<(state: string) => void>()

mock.module('react-native', () => ({
  ...reactNativeMock(),
  AppState: {
    addEventListener: (_event: 'change', listener: (state: string) => void) => {
      appStateListeners.add(listener)
      return {
        remove: () => {
          appStateListeners.delete(listener)
        },
      }
    },
    currentState: 'active',
  },
  Pressable: ({
    accessibilityLabel,
    onPress,
    children,
  }: {
    accessibilityLabel?: string
    onPress?: () => void
    children?: ReactNode
  }) =>
    createElement(
      'button',
      { 'aria-label': accessibilityLabel, onClick: onPress, type: 'button' },
      children,
    ),
}))

mock.module('@dltech/atlas-ui-native', () => ({
  EFontWeight: { Medium: 'medium' },
  ETextRole: { Xs: 'xs' },
  ETextTone: { Muted: 'muted' },
  Icon: () => null,
  Spinner: () => null,
  Text: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
  useTheme: () => ({ foreground: '#e5e5e5', mutedForeground: '#8a8a8a', warning: '#c9a227' }),
  withAlpha: () => 'transparent',
}))

mock.module('lucide-react-native', () => ({
  ArrowUpRight: () => null,
  ClockArrowDown: () => null,
  X: () => null,
}))

const opened: string[] = []
mock.module('expo-web-browser', () => ({
  openAuthSessionAsync: async () => ({ type: 'cancel' }),
  openBrowserAsync: async (url: string) => {
    opened.push(url)
  },
}))

const INSTALL_URL = 'https://github.com/apps/atlas/installations/new'

type TUser = { id: string }
const auth: { user: TUser | undefined; api: unknown } = { user: undefined, api: undefined }

mock.module('../../auth/auth-provider', () => ({
  useAuth: () => ({ api: auth.api, user: auth.user }),
}))

const { useRepoTracking } = await import('../use-repo-tracking')
const { resetRepoTracking } = await import('../repo-tracking-source')
const { PollingNotice } = await import('../polling-notice')

let holdQueries = false
let heldReleases: (() => void)[] = []

const releaseQueries = async (): Promise<void> => {
  const waiting = heldReleases
  heldReleases = []
  for (const release of waiting) release()
  await Promise.resolve()
}

const trackingApi = () => {
  const queried: string[][] = []
  const dismissed: string[] = []
  const api = {
    github: {
      repoTracking: {
        query: async ({ repos }: { repos: string[] }) => {
          queried.push(repos)
          if (holdQueries) {
            await new Promise<void>((release) => heldReleases.push(release))
          }
          return {
            repos: repos.map((repo) =>
              dismissed.includes(repo)
                ? { repoFullName: repo, tracking: ERepoTracking.Polled }
                : { repoFullName: repo, tracking: ERepoTracking.Polled, installUrl: INSTALL_URL },
            ),
          }
        },
      },
      dismissAppInstallNotice: {
        mutate: async ({ repoFullName }: { repoFullName: string }) => {
          dismissed.push(repoFullName)
        },
      },
    },
  }
  return { api, queried, dismissed }
}

const REPOS = ['hannibalai/lotus-maintainer', 'hannibalai/lotus-web']

type TProbe = ReturnType<typeof useRepoTracking> & {
  notice: ReturnType<typeof pollingNoticeOf>
}

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  let current: TProbe | null = null
  let updateUser: ((next: () => TUser | undefined) => void) | null = null

  const ProbeView = () => {
    const [user, setUser] = useState<TUser | undefined>(auth.user)
    updateUser = (next) => setUser(next)
    auth.user = user
    const view = useRepoTracking({ repos: REPOS })
    const notice = pollingNoticeOf({ repos: REPOS, tracking: view.tracking })
    current = { ...view, notice }
    return notice === undefined ? null : (
      <PollingNotice
        key={notice.repoFullName}
        repoFullName={notice.repoFullName}
        installUrl={notice.installUrl}
      />
    )
  }

  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => {
    root.render(<ProbeView />)
  })
  await act(async () => undefined)

  const viewOf = (): TProbe => {
    if (current === null) throw new Error('the tracking hook is not rendered')
    return current
  }

  const labels = (): string[] =>
    [...host.querySelectorAll('button')]
      .map((element) => element.getAttribute('aria-label') ?? '')
      .filter((label) => label.startsWith('Dismiss the polling notice'))

  return {
    host,
    view: viewOf,
    labels,
    refresh: async () => {
      await act(async () => {
        viewOf().refresh()
      })
      await act(async () => undefined)
    },
    foreground: async () => {
      await act(async () => {
        for (const listener of [...appStateListeners]) listener('active')
      })
      await act(async () => undefined)
    },
    switchUser: async (user: TUser) => {
      await act(async () => {
        updateUser?.(() => user)
      })
      await act(async () => undefined)
    },
    dismiss: async () => {
      const button = [...host.querySelectorAll('button')].find((element) =>
        element.getAttribute('aria-label')?.startsWith('Dismiss the polling notice'),
      )
      await act(async () => {
        button?.click()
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
  resetRepoTracking()
  opened.length = 0
  appStateListeners.clear()
  holdQueries = false
  heldReleases = []
  auth.user = { id: 'user-a' }
})

describe('useRepoTracking', () => {
  it('asks about the coverage of its repos once mounted', async () => {
    const { api, queried } = trackingApi()
    auth.api = api
    const probe = await mounted()
    expect(queried).toEqual([[...REPOS].sort()])
    await probe.unmount()
  })

  it('asks again when refreshed', async () => {
    const { api, queried } = trackingApi()
    auth.api = api
    const probe = await mounted()
    await probe.refresh()
    expect(queried).toHaveLength(2)
    await probe.unmount()
  })

  it('asks once while a refresh is already in flight', async () => {
    const { api, queried } = trackingApi()
    auth.api = api
    const probe = await mounted()
    await act(async () => {
      probe.view().refresh()
      probe.view().refresh()
    })
    await act(async () => undefined)
    expect(queried).toHaveLength(2)
    await probe.unmount()
  })

  it('asks again when the app comes back to the foreground', async () => {
    const { api, queried } = trackingApi()
    auth.api = api
    const probe = await mounted()
    await probe.foreground()
    expect(queried).toHaveLength(2)
    await probe.unmount()
  })

  it('drops the previous user coverage and asks for the new one', async () => {
    const { api, queried } = trackingApi()
    auth.api = api
    const probe = await mounted()
    expect(probe.labels()).toEqual(['Dismiss the polling notice for hannibalai/lotus-maintainer'])

    holdQueries = true
    await probe.switchUser({ id: 'user-b' })

    expect(probe.view().notice).toBeUndefined()
    expect(probe.labels()).toEqual([])
    expect(queried).toHaveLength(2)

    await act(async () => {
      await releaseQueries()
    })
    await act(async () => undefined)
    expect(probe.view().notice?.repoFullName).toBe('hannibalai/lotus-maintainer')
    await probe.unmount()
  })

  it('shows the next polled repo once the first notice is dismissed', async () => {
    const { api, dismissed } = trackingApi()
    auth.api = api
    const probe = await mounted()
    expect(probe.labels()).toEqual(['Dismiss the polling notice for hannibalai/lotus-maintainer'])

    await probe.dismiss()

    expect(dismissed).toEqual(['hannibalai/lotus-maintainer'])
    expect(probe.labels()).toEqual(['Dismiss the polling notice for hannibalai/lotus-web'])
    await probe.unmount()
  })
})
