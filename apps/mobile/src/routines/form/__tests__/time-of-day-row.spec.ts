import { fieldsOfCron } from '@dltech/atlas-client/routines'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement } from 'react'

import { reactNativeMock, uiNativeMock } from '../../../thread/__tests__/react-native-mock'

let typeInto = (_text: string) => {}

mock.module('react-native', reactNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)
const realFieldRow = { ...(await import('../../../settings/field-row')) }
mock.module('../../../settings/field-row', () => ({
  FieldRow: (props: { value: string; onChangeText: (text: string) => void }) => {
    typeInto = props.onChangeText
    return createElement('output', { 'data-time': props.value })
  },
}))

const { TimeOfDayRow } = await import('../time-of-day-row')

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  let fields = fieldsOfCron('0 7 * * *')
  const render = async () =>
    act(async () =>
      root.render(
        createElement(TimeOfDayRow, {
          fields,
          onChange: (next) => {
            fields = next
          },
        }),
      ),
    )
  await render()
  return {
    arrive: async (cron: string) => {
      fields = fieldsOfCron(cron)
      await render()
    },
    type: async (text: string) => {
      await act(async () => typeInto(text))
      await render()
    },
    time: () => host.querySelector<HTMLElement>('[data-time]')?.dataset.time,
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  mock.module('../../../settings/field-row', () => realFieldRow)
  await GlobalRegistrator.unregister()
})

describe('the start time field', () => {
  it('shows a time that changed outside it', async () => {
    const row = await mounted()
    await row.arrive('0 6 * * *')

    expect(row.time()).toBe('06:00')
    await row.unmount()
  })

  it('keeps what is being typed, also after it read as a time', async () => {
    const row = await mounted()

    await row.type('9:1')
    expect(row.time()).toBe('9:1')
    await row.type('9:15')
    expect(row.time()).toBe('9:15')

    await row.arrive('30 6 * * *')
    expect(row.time()).toBe('06:30')
    await row.unmount()
  })
})
