import { EDataSource, EJobKind, EMergePolicy, EPublisher } from '@dltech/atlas-core'
import {
  FACTORY_CHANGED_ELSEWHERE,
  type FactorySetupJob,
  NO_FACTORY_CONFLICTS,
  timezoneLabelOf,
} from '@dltech/atlas-client/factory'
import type { FactoryJob, FactoryView } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import { mockSettingsParts } from '../../settings/__tests__/settings-parts-mock'
import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'

const nothing = () => null
const Children = ({ children }: { children?: ReactNode }) => createElement('div', null, children)
let typeLimit = (_text: string) => {}
let reschedule = (_cron: string) => {}

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('expo-router', expoRouterMock)
mock.module('@dltech/atlas-ui-native', () => ({
  ...uiNativeMock(),
  CardList: Children,
  CardRow: Children,
  Button: ({ label, disabled }: { label: string; disabled?: boolean }) =>
    createElement('button', { 'aria-label': label, disabled, type: 'button' }, label),
  Switch: ({ accessibilityLabel, disabled }: { accessibilityLabel: string; disabled?: boolean }) =>
    createElement('input', { 'aria-label': accessibilityLabel, disabled, type: 'checkbox' }),
}))
mock.module('../../settings/settings-provider', () => ({
  useSettings: () => ({ values: new Map() }),
}))
mock.module('../../settings/choice-row', () => ({ ChoiceRow: nothing }))
mock.module('../../settings/field-row', () => ({
  FieldRow: ({ onChangeText }: { onChangeText: (text: string) => void }) => {
    typeLimit = onChangeText
    return null
  },
}))
const restoreSettingsParts = await mockSettingsParts({
  ActionRow: nothing,
  NavRow: ({ label }: { label: string }) => createElement('span', null, label),
})
mock.module('../setup/factory-custom-job', () => ({ FactoryCustomJob: nothing }))
mock.module('../setup/factory-job-schedule-rows', () => ({
  JobScheduleRows: ({ onChange }: { onChange: (cron: string) => void }) => {
    reschedule = onChange
    return null
  },
}))
mock.module('../use-factory-client', () => ({ useFactoryClient: () => null }))

const { FactorySetup } = await import('../setup/factory-setup')
const { FactorySetupShared } = await import('../setup/factory-setup-shared')
const { FactorySetupJobRow } = await import('../setup/factory-setup-job-row')

const view: FactoryView = {
  projectId: 'p1',
  projectName: 'Harbor',
  factory: null,
  repositories: [],
  openWorkLimit: 3,
  jobs: [],
  shipped: [],
  shippedTotal: 0,
  missingSources: [],
}

const CONNECT = 'Connect one to turn the factory on.'

const mounted = async (node: ReactNode) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = async (next: ReactNode) => act(async () => root.render(next))
  await render(node)
  return {
    render,
    text: () => host.textContent ?? '',
    turnOn: () =>
      host.querySelector<HTMLButtonElement>('button[aria-label="Turn on factory"]')?.disabled,
    locked: (name: string) =>
      host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)?.disabled,
    press: async (label: string) =>
      act(async () =>
        host.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`)?.click(),
      ),
    type: async (text: string) => act(async () => typeLimit(text)),
    reschedule: async (cron: string) => act(async () => reschedule(cron)),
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
      <FactorySetupShared
        projectId="p1"
        draft={draft}
        turningOn={false}
        conflicts={NO_FACTORY_CONFLICTS}
        onChange={nothing}
      />,
    )
    expect(screen.text()).toContain('Without a repository the jobs have nothing to maintain.')
    expect(screen.text()).not.toContain(CONNECT)
    await screen.unmount()
  })
})

const AT = '2027-01-01T08:00:00.000Z'

const jobOf = (cron: string): FactoryJob => ({
  routine: {
    routineId: 'rt-1',
    projectId: 'p1',
    name: 'Test health',
    prompt: 'Do the job.',
    cron,
    timezone: 'UTC',
    once: false,
    publisher: EPublisher.AtlasBot,
    enabled: true,
    model: null,
    effort: null,
    fast: null,
    nextRunAt: AT,
    lastRunAt: null,
    lastSessionId: null,
    createdAt: AT,
    updatedAt: AT,
    jobKind: EJobKind.TestHealth,
  },
  instructions: '',
  nextRunAt: AT,
  lastRun: null,
})

const running: FactoryView = {
  ...view,
  factory: { enabled: true },
  repositories: [{ repo: 'harbor/app', policy: EMergePolicy.Manual }],
  jobs: [jobOf('0 7 * * *')],
}

const setupJob: FactorySetupJob = {
  key: 'production-errors',
  kind: EJobKind.ProductionErrors,
  name: 'Production errors',
  description: 'Investigate new errors in production.',
  missing: EDataSource.Posthog,
  enabled: true,
  cron: '0 6 * * *',
  instructions: '',
  routineId: 'rt-2',
  savedCron: '0 6 * * *',
  savedEnabled: true,
  timezone: 'Asia/Tokyo',
}

const row = (job: FactorySetupJob, heading = 'UTC') => (
  <FactorySetupJobRow
    job={job}
    heading={heading}
    conflict={false}
    onToggle={nothing}
    onSchedule={nothing}
  />
)

describe('the jobs of a factory setup', () => {
  it('lets a job that lost its data source be turned off and blocks only turning one on', async () => {
    const on = await mounted(row(setupJob))
    expect(on.locked('Production errors')).toBe(false)
    await on.unmount()

    const never = await mounted(row({ ...setupJob, enabled: false, savedEnabled: null }))
    expect(never.locked('Production errors')).toBe(true)
    await never.unmount()
  })

  it('names the zone of a job that runs in another one than the heading', async () => {
    const away = await mounted(row(setupJob))
    expect(away.text()).toContain(`Runs on ${timezoneLabelOf('Asia/Tokyo')}`)
    await away.unmount()

    const home = await mounted(row(setupJob, 'Asia/Tokyo'))
    expect(home.text()).not.toContain('Runs on')
    await home.unmount()
  })
})

describe('a factory with every job off', () => {
  const PAUSED = 'All jobs will be paused.'
  const off = { ...jobOf('0 7 * * *') }
  const idle = { ...off, routine: { ...off.routine, enabled: false } }

  it('says saving pauses all jobs', async () => {
    const screen = await mounted(
      <FactorySetup view={{ ...running, jobs: [idle] }} onDismiss={nothing} />,
    )
    expect(screen.text()).toContain(PAUSED)
    await screen.unmount()
  })

  it('says nothing of it while one is on, or while turning on is blocked', async () => {
    const on = await mounted(<FactorySetup view={running} onDismiss={nothing} />)
    expect(on.text()).not.toContain(PAUSED)
    await on.unmount()

    const blocked = await mounted(<FactorySetup view={view} onDismiss={nothing} />)
    expect(blocked.text()).not.toContain(PAUSED)
    await blocked.unmount()
  })
})

describe('a factory setup edited on two devices', () => {
  const setup = (shown: FactoryView) => <FactorySetup view={shown} onDismiss={nothing} />

  it('says which open work limit changed elsewhere', async () => {
    const screen = await mounted(setup(running))
    await screen.type('5')
    expect(screen.text()).not.toContain(FACTORY_CHANGED_ELSEWHERE)
    await screen.render(setup({ ...running, openWorkLimit: 7 }))
    expect(screen.text()).toContain(FACTORY_CHANGED_ELSEWHERE)
    await screen.unmount()
  })

  it('says which job schedule changed elsewhere', async () => {
    const screen = await mounted(setup(running))
    await screen.press('Schedule of Test health')
    await screen.reschedule('0 9 * * *')
    await screen.render(setup({ ...running, jobs: [jobOf('0 11 * * *')] }))
    expect(screen.text()).toContain(FACTORY_CHANGED_ELSEWHERE)
    await screen.unmount()
  })
})
