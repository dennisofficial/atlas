import { CHANGED_ELSEWHERE } from '@dltech/atlas-client/routines'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import { mockSettingsParts } from '../../settings/__tests__/settings-parts-mock'
import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'
import { notifyRoutinesChanged } from '../routine-changes'
import { api, baseRoutine, resetWorld, sentTo, world } from './routine-screen-world'

let closed = 0
const fields = new Map<string, { value: string; change: (text: string) => void }>()

const nothing = () => null
const box = ({ children }: { children?: ReactNode }) => createElement('div', null, children)

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)
mock.module('expo-router', () => ({
  ...expoRouterMock(),
  router: { push: () => undefined, back: () => (closed += 1) },
  usePathname: () => '/',
}))
mock.module('../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))
const SETTINGS = { ready: true, read: () => '' }
mock.module('../../settings/settings-provider', () => ({ useSettings: () => SETTINGS }))
mock.module('../form/routine-model-section', () => ({ RoutineModelSection: nothing }))
mock.module('../../projects/use-modal-dismiss-lock', () => ({ useModalDismissLock: nothing }))

const realFieldRow = { ...(await import('../../settings/field-row')) }
const realSwitchRow = { ...(await import('../../settings/switch-row')) }
const realChoiceRow = { ...(await import('../../settings/choice-row')) }
const realHeaderAction = { ...(await import('../../settings/header-action')) }
const realSettingsScroll = { ...(await import('../../settings/settings-scroll')) }

mock.module('../../settings/field-row', () => ({
  FieldRow: (props: { label: string; value: string; onChangeText: (text: string) => void }) => {
    fields.set(props.label, { value: props.value, change: props.onChangeText })
    return null
  },
}))
mock.module('../../settings/switch-row', () => ({ SwitchRow: nothing }))
mock.module('../../settings/choice-row', () => ({ ChoiceRow: nothing }))
mock.module('../../settings/header-action', () => ({
  HeaderAction: (props: { accessibilityLabel: string; disabled?: boolean; onPress: () => void }) =>
    createElement('button', {
      type: 'button',
      'aria-label': props.accessibilityLabel,
      disabled: props.disabled,
      onClick: props.onPress,
    }),
}))
mock.module('../../settings/settings-scroll', () => ({ SettingsScroll: box }))
const restoreSettingsParts = await mockSettingsParts({
  NavRow: nothing,
  Row: nothing,
  Section: box,
  StatusRows: nothing,
})

const { RoutineFormProvider } = await import('../form/routine-form-provider')
const { default: RoutineFormScreen } = await import('../../app/(app)/routine-form/index')

const settle = async () => {
  for (let turn = 0; turn < 5; turn += 1) {
    await act(async () => void (await new Promise<void>((done) => setTimeout(done, 0))))
  }
}

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <RoutineFormProvider routineId="rt-1">
        <RoutineFormScreen />
      </RoutineFormProvider>,
    ),
  )
  await settle()
  const field = (label: string) => {
    const found = fields.get(label)
    if (found === undefined) throw new Error(`no ${label} field`)
    return found
  }
  return {
    text: () => host.textContent ?? '',
    value: (label: string) => field(label).value,
    enter: async (label: string, text: string) => act(async () => field(label).change(text)),
    changeElsewhere: async (patch: Partial<typeof baseRoutine>) => {
      world.routine = { ...world.routine, ...patch }
      await act(async () => notifyRoutinesChanged())
      await settle()
    },
    save: async () => {
      const button = host.querySelector<HTMLButtonElement>('button[aria-label="Save routine"]')
      if (button === null) throw new Error('no save button')
      await act(async () => button.click())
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
  mock.module('../../settings/field-row', () => realFieldRow)
  mock.module('../../settings/switch-row', () => realSwitchRow)
  mock.module('../../settings/choice-row', () => realChoiceRow)
  mock.module('../../settings/header-action', () => realHeaderAction)
  mock.module('../../settings/settings-scroll', () => realSettingsScroll)
  restoreSettingsParts()
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  resetWorld()
  fields.clear()
  closed = 0
})

describe('editing a routine on a phone', () => {
  it('sends nothing and closes when nothing changed', async () => {
    const form = await mounted()
    await form.save()

    expect(sentTo('routines.update')).toEqual([])
    expect(closed).toBe(1)
    await form.unmount()
  })

  it('follows what changed elsewhere and saves only its own change', async () => {
    const form = await mounted()
    await form.enter('Name', 'Nightly audit')
    await form.changeElsewhere({ prompt: 'Only the API.', cron: '0 6 * * *', enabled: false })

    expect(form.value('Prompt')).toBe('Only the API.')
    expect(form.value('Name')).toBe('Nightly audit')
    expect(form.text()).not.toContain(CHANGED_ELSEWHERE)

    await form.save()

    expect(sentTo('routines.update')).toEqual([{ routineId: 'rt-1', name: 'Nightly audit' }])
    await form.unmount()
  })

  it('keeps a field both sides changed, and says so', async () => {
    const form = await mounted()
    await form.enter('Prompt', 'Check twice.')
    await form.changeElsewhere({ prompt: 'Only the API.' })

    expect(form.value('Prompt')).toBe('Check twice.')
    expect(form.text()).toContain(CHANGED_ELSEWHERE)

    await form.save()

    expect(sentTo('routines.update')).toEqual([{ routineId: 'rt-1', prompt: 'Check twice.' }])
    await form.unmount()
  })
})
