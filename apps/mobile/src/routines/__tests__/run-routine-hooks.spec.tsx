import type { Routine } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'
import { baseRoutine } from './routine-screen-world'

const opened: string[] = []
const started: string[] = []
const answers: { finish: () => void; fail: () => void }[] = []

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)
mock.module('expo-router', expoRouterMock)

const { subscribeSessionRequests } = await import('../../navigation/open-session')
const { useRunRoutine } = await import('../use-run-routine')
const { useFactoryRunNow } = await import('../../factory/use-factory-run-now')

const runNow = ({ routineId }: { routineId: string }) => {
  started.push(routineId)
  return new Promise<{ sessionId: string }>((resolve, reject) => {
    answers.push({
      finish: () => resolve({ sessionId: 's-new' }),
      fail: () => reject(new Error('offline')),
    })
  })
}

type TRun = (routine: Routine) => void

const mounted = async (useRun: () => TRun) => {
  const { createRoot } = await import('react-dom/client')
  const held: { run: TRun } = { run: () => undefined }
  const Probe = () => {
    held.run = useRun()
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  return {
    press: async (...routines: Routine[]) =>
      act(async () => {
        for (const routine of routines) held.run(routine)
      }),
    answer: async (how: 'finish' | 'fail') => act(async () => answers.at(-1)?.[how]()),
    unmount: async () => act(async () => root.unmount()),
  }
}

const useListRun = (): TRun => {
  const run = useRunRoutine({ runNow })
  return (routine) => void run(routine)
}

const useJobRun = (): TRun => {
  const { runNow: run } = useFactoryRunNow({ routines: { runNow } })
  return ({ routineId, name }) => void run({ routineId, name })
}

const other: Routine = { ...baseRoutine, routineId: 'rt-2' }

let stopListening = (): void => undefined

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  stopListening = subscribeSessionRequests((id) => opened.push(id))
})
afterAll(async () => {
  stopListening()
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  opened.length = 0
  started.length = 0
  answers.length = 0
})

for (const [where, useRun] of [
  ['the routines list', useListRun],
  ['a factory page', useJobRun],
] as const) {
  describe(`running a routine from ${where}`, () => {
    it('starts one run for two quick taps, and another routine meanwhile', async () => {
      const screen = await mounted(useRun)
      await screen.press(baseRoutine, baseRoutine, other)

      expect(started).toEqual(['rt-1', 'rt-2'])
      await screen.unmount()
    })

    it('takes a new tap once the request ends, also when it failed', async () => {
      const screen = await mounted(useRun)
      await screen.press(baseRoutine)
      await screen.answer('fail')
      await screen.press(baseRoutine)
      await screen.answer('finish')
      await screen.press(baseRoutine)

      expect(started).toEqual(['rt-1', 'rt-1', 'rt-1'])
      expect(opened).toEqual(['s-new'])
      await screen.unmount()
    })
  })
}
