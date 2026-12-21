import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { ERepoTracking } from '@dltech/atlas-core'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import { reactNativeMock } from '../../thread/__tests__/react-native-mock'

mock.module('react-native', () => ({
  ...reactNativeMock(),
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

const opened: string[] = []
mock.module('lucide-react-native', () => ({
  ArrowUpRight: () => null,
  ClockArrowDown: () => null,
  X: () => null,
}))
mock.module('expo-web-browser', () => ({
  openAuthSessionAsync: async () => ({ type: 'cancel' }),
  openBrowserAsync: async (url: string) => {
    opened.push(url)
  },
}))

const dismissed: string[] = []
const queried: string[][] = []
let dismissFails = false
const api = {
  github: {
    repoTracking: {
      query: async ({ repos }: { repos: string[] }) => {
        queried.push(repos)
        return {
          repos: repos.map((repo) => ({
            repoFullName: repo,
            tracking: ERepoTracking.Polled,
          })),
        }
      },
    },
    dismissAppInstallNotice: {
      mutate: async ({ repoFullName }: { repoFullName: string }) => {
        if (dismissFails) throw new Error('offline')
        dismissed.push(repoFullName)
      },
    },
  },
}
mock.module('../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const { PollingNotice } = await import('../polling-notice')
const { loadRepoTracking, resetRepoTracking } = await import('../repo-tracking-source')

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

beforeEach(() => {
  opened.length = 0
  dismissed.length = 0
  queried.length = 0
  dismissFails = false
  resetRepoTracking()
})

const renderNotice = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => {
    root.render(
      <PollingNotice
        repoFullName="hannibalai/lotus-maintainer"
        installUrl="https://install.test"
      />,
    )
  })
  return { host, root }
}

const controlLabelled = (host: HTMLElement, label: string): HTMLElement | undefined =>
  [...host.querySelectorAll('button')].find(
    (element) => element.getAttribute('aria-label') === label,
  ) as HTMLElement | undefined

describe('PollingNotice', () => {
  it('says polling can take up to 5 min and offers the install link', async () => {
    const { host, root } = await renderNotice()
    expect(host.textContent).toContain('Polling: up to 5 min for PR updates')
    expect(host.textContent).toContain('Install Atlas GitHub App')
    await act(async () => root.unmount())
  })

  it('opens the install page when the install link is tapped, then refreshes coverage', async () => {
    resetRepoTracking()
    await loadRepoTracking({ api, repos: ['hannibalai/lotus-maintainer'] })
    const { host, root } = await renderNotice()
    const install = controlLabelled(host, 'Install Atlas GitHub App')
    await act(async () => install?.click())
    expect(opened).toEqual(['https://install.test'])
    expect(queried).toHaveLength(2)
    await act(async () => root.unmount())
  })

  it('writes the dismissal for the notice repo when dismissed', async () => {
    const { host, root } = await renderNotice()
    const dismiss = controlLabelled(
      host,
      'Dismiss the polling notice for hannibalai/lotus-maintainer',
    )
    await act(async () => dismiss?.click())
    await act(async () => undefined)
    expect(dismissed).toEqual(['hannibalai/lotus-maintainer'])
    await act(async () => root.unmount())
  })

  it('swallows a failed dismissal', async () => {
    dismissFails = true
    const { host, root } = await renderNotice()
    const dismiss = controlLabelled(
      host,
      'Dismiss the polling notice for hannibalai/lotus-maintainer',
    )
    await act(async () => dismiss?.click())
    await act(async () => undefined)
    expect(dismissed).toEqual([])
    expect(host.textContent).toContain('Polling: up to 5 min for PR updates')
    await act(async () => root.unmount())
  })
})
