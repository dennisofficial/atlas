import { FACTORY_CHANGED_ELSEWHERE } from '@dltech/atlas-client/factory'
import { EDataSource, EJobKind, EPublisher } from '@dltech/atlas-core'
import type { FactoryView, RoutineUpdateInput } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'
import { EFactoryPage } from '../factory-page-state'

const AT = '2027-01-01T08:00:00.000Z'

const viewOf = (over: {
  enabled: boolean
  kind?: EJobKind
  cron?: string
  instructions?: string
}): FactoryView => ({
  projectId: 'p1',
  projectName: 'Harbor',
  factory: { enabled: true },
  repositories: [],
  openWorkLimit: 3,
  shipped: [],
  shippedTotal: 0,
  missingSources: [EDataSource.Posthog],
  jobs: [
    {
      routine: {
        routineId: 'rt-1',
        projectId: 'p1',
        name: 'Nightly job',
        prompt: 'Do the job.',
        cron: over.cron ?? '0 7 * * *',
        timezone: 'UTC',
        once: false,
        publisher: EPublisher.AtlasBot,
        enabled: over.enabled,
        model: null,
        effort: null,
        fast: null,
        nextRunAt: AT,
        lastRunAt: null,
        lastSessionId: null,
        createdAt: AT,
        updatedAt: AT,
        jobKind: over.kind ?? EJobKind.TestHealth,
      },
      instructions: over.instructions ?? '',
      nextRunAt: AT,
      lastRun: null,
    },
  ],
})

let view = viewOf({ enabled: true })
let reschedule = (_cron: string) => {}
let instruct = (_text: string) => {}
const updateJob = mock(async (_input: RoutineUpdateInput) => undefined)

const nothing = () => null
const Children = ({ children }: { children?: ReactNode }) => createElement('div', null, children)
const control = (args: {
  label: string
  disabled?: boolean | undefined
  on?: boolean
  onClick: () => void
}) =>
  createElement('button', {
    'aria-label': args.label,
    disabled: args.disabled,
    'data-on': args.on,
    onClick: args.onClick,
    type: 'button',
  })

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('expo-router', expoRouterMock)
mock.module('@dltech/atlas-ui-native', () => ({ ...uiNativeMock(), CardList: Children }))
mock.module('../../settings/switch-row', () => ({
  SwitchRow: (props: {
    label: string
    value: boolean
    disabled?: boolean
    onValueChange: (value: boolean) => void
  }) =>
    control({
      label: props.label,
      disabled: props.disabled,
      on: props.value,
      onClick: () => props.onValueChange(!props.value),
    }),
}))
mock.module('../../settings/header-action', () => ({
  HeaderAction: (props: { accessibilityLabel: string; disabled?: boolean; onPress: () => void }) =>
    control({
      label: props.accessibilityLabel,
      disabled: props.disabled,
      onClick: props.onPress,
    }),
}))
const realFieldRow = { ...(await import('../../settings/field-row')) }
mock.module('../../settings/field-row', () => ({
  FieldRow: (props: { value: string; onChangeText: (text: string) => void }) => {
    instruct = props.onChangeText
    return createElement('output', { 'data-instructions': props.value })
  },
}))
mock.module('../setup/factory-job-schedule-rows', () => ({
  JobScheduleRows: ({ cron, onChange }: { cron: string; onChange: (cron: string) => void }) => {
    reschedule = onChange
    return createElement('output', { 'data-cron': cron })
  },
}))
mock.module('../../layout/tab-scroll', () => ({ TabScroll: Children }))
mock.module('../../navigation/modal-cancel', () => ({ modalCancelOptionsOf: () => ({}) }))
mock.module('../../projects/use-modal-dismiss-lock', () => ({ useModalDismissLock: nothing }))
mock.module('../use-factory-view', () => ({
  useFactoryView: () => ({ view, page: EFactoryPage.Ready, reload: nothing }),
}))
mock.module('../use-factory-client', () => ({ useFactoryClient: () => ({ updateJob }) }))

const { FactoryJobFormScreen } = await import('../job/factory-job-form-screen')

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = async () =>
    act(async () => root.render(<FactoryJobFormScreen projectId="p1" routineId="rt-1" />))
  await render()
  const button = (label: string) => {
    const found = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    if (found === null) throw new Error(`No ${label} button`)
    return found
  }
  return {
    render,
    button,
    press: async (label: string) => act(async () => button(label).click()),
    reschedule: async (cron: string) => act(async () => reschedule(cron)),
    instruct: async (text: string) => act(async () => instruct(text)),
    text: () => host.textContent ?? '',
    cron: () => host.querySelector<HTMLElement>('[data-cron]')?.dataset.cron,
    instructions: () =>
      host.querySelector<HTMLElement>('[data-instructions]')?.dataset.instructions,
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  mock.module('../../settings/field-row', () => realFieldRow)
  await GlobalRegistrator.unregister()
})
beforeEach(() => updateJob.mockClear())

describe('editing a factory job', () => {
  it('saves only what was changed here, whatever another device did meanwhile', async () => {
    view = viewOf({ enabled: true })
    const form = await mounted()
    await form.reschedule('0 9 * * *')
    view = viewOf({ enabled: false })
    await form.render()
    await form.press('Save job')
    expect(updateJob).toHaveBeenCalledWith({ routineId: 'rt-1', cron: '0 9 * * *' })
    await form.unmount()
  })

  it('shows what another device changed in the fields left alone here', async () => {
    view = viewOf({ enabled: true })
    const form = await mounted()
    await form.press('Enabled')
    view = viewOf({ enabled: true, cron: '0 6 * * *', instructions: 'Only the API.' })
    await form.render()

    expect(form.button('Enabled').dataset.on).toBe('false')
    expect(form.cron()).toBe('0 6 * * *')
    expect(form.instructions()).toBe('Only the API.')
    expect(form.text()).not.toContain(FACTORY_CHANGED_ELSEWHERE)
    await form.unmount()
  })

  it('keeps an edited field another device also changed, and says so', async () => {
    view = viewOf({ enabled: true })
    const form = await mounted()
    await form.instruct('Check twice.')
    view = viewOf({ enabled: true, instructions: 'Only the API.' })
    await form.render()

    expect(form.instructions()).toBe('Check twice.')
    expect(form.text()).toContain(FACTORY_CHANGED_ELSEWHERE)

    await form.press('Save job')
    expect(updateJob).toHaveBeenCalledWith({ routineId: 'rt-1', prompt: 'Check twice.' })
    await form.unmount()
  })

  it('keeps a job that lost its data source editable, and lets it be paused', async () => {
    view = viewOf({ enabled: true, kind: EJobKind.ProductionErrors })
    const form = await mounted()
    expect(form.button('Save job').disabled).toBe(false)
    await form.press('Enabled')
    expect(form.button('Enabled').dataset.on).toBe('false')
    expect(form.button('Enabled').disabled).toBe(false)
    await form.press('Save job')
    expect(updateJob).toHaveBeenCalledWith({ routineId: 'rt-1', enabled: false })
    await form.unmount()
  })

  it('does not turn on a paused job without its data source', async () => {
    view = viewOf({ enabled: false, kind: EJobKind.ProductionErrors })
    const form = await mounted()
    expect(form.button('Enabled').disabled).toBe(true)
    await form.unmount()
  })
})
