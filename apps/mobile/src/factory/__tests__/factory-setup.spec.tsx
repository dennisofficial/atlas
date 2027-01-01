import { EMergePolicy } from '@dltech/atlas-core'
import type { FactoryView } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'

const nothing = () => null
const Children = ({ children }: { children?: ReactNode }) => createElement('div', null, children)

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('expo-router', expoRouterMock)
mock.module('@dltech/atlas-ui-native', () => ({
  ...uiNativeMock(),
  CardList: Children,
  CardRow: Children,
  Button: ({ label, disabled }: { label: string; disabled?: boolean }) =>
    createElement('button', { 'aria-label': label, disabled, type: 'button' }, label),
}))
mock.module('../../settings/settings-provider', () => ({
  useSettings: () => ({ values: new Map() }),
}))
mock.module('../../settings/choice-row', () => ({ ChoiceRow: nothing }))
mock.module('../../settings/field-row', () => ({ FieldRow: nothing }))
mock.module('../../settings/settings-parts', () => ({
  ActionRow: nothing,
  NavRow: ({ label }: { label: string }) => createElement('span', null, label),
  EActionTone: { Destructive: 'destructive' },
}))
mock.module('../setup/factory-custom-job', () => ({ FactoryCustomJob: nothing }))
mock.module('../setup/factory-setup-job-row', () => ({ FactorySetupJobRow: nothing }))
mock.module('../use-factory-client', () => ({ useFactoryClient: () => null }))

const { FactorySetup } = await import('../setup/factory-setup')
const { FactorySetupShared } = await import('../setup/factory-setup-shared')

const view: FactoryView = {
  projectId: 'p1',
  projectName: 'Harbor',
  factory: null,
  repositories: [],
  openWorkLimit: 3,
  jobs: [],
  shipped: [],
  missingSources: [],
}

const CONNECT = 'Connect one to turn the factory on.'

const mounted = async (node: ReactNode) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(node))
  return {
    text: () => host.textContent ?? '',
    turnOn: () =>
      host.querySelector<HTMLButtonElement>('button[aria-label="Turn on factory"]')?.disabled,
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})

describe('setting up a factory for a project without a repository', () => {
  it('keeps Turn on factory off and says to connect one', async () => {
    const screen = await mounted(<FactorySetup view={view} onDismiss={nothing} />)
    expect(screen.turnOn()).toBe(true)
    expect(screen.text()).toContain(CONNECT)
    expect(screen.text()).toContain('Connect a repository')
    await screen.unmount()
  })

  it('asks for nothing once there is one', async () => {
    const connected = {
      ...view,
      repositories: [{ repo: 'harbor/app', policy: EMergePolicy.Manual }],
    }
    const screen = await mounted(<FactorySetup view={connected} onDismiss={nothing} />)
    expect(screen.text()).not.toContain('Without a repository')
    await screen.unmount()
  })

  it('leaves out the turning on while the factory already runs', async () => {
    const draft = {
      jobs: [],
      repositories: [],
      savedRepositories: [],
      openWorkLimit: '3',
      savedOpenWorkLimit: '3',
    }
    const screen = await mounted(
      <FactorySetupShared projectId="p1" draft={draft} turningOn={false} onChange={nothing} />,
    )
    expect(screen.text()).toContain('Without a repository the jobs have nothing to maintain.')
    expect(screen.text()).not.toContain(CONNECT)
    await screen.unmount()
  })
})
