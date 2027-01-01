import { ECallState, type ToolCall } from '@dltech/atlas-client/transcript'
import { toCallId } from '@dltech/atlas-core'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode, type Ref, useImperativeHandle } from 'react'

import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../__tests__/react-native-mock'
import { commandOutputFake } from './command-output-fake'
import { screenFocusFake } from './screen-focus-fake'

type TScrollEvent = {
  nativeEvent: {
    contentOffset: { y: number }
    contentSize: { height: number }
    layoutMeasurement: { height: number }
  }
}

type TScrollProps = {
  ref?: Ref<{ scrollToEnd: () => void }>
  children?: ReactNode
  onContentSizeChange?: () => void
  onScrollBeginDrag?: (event: TScrollEvent) => void
  onScrollEndDrag?: (event: TScrollEvent) => void
}

const fake = commandOutputFake()
const scrollToEnd = mock(() => undefined)
let scroll: TScrollProps = {}

const ScrollView = (props: TScrollProps) => {
  scroll = props
  useImperativeHandle(props.ref, () => ({ scrollToEnd }))
  return createElement('div', null, props.children)
}

const Nothing = () => null

mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api: fake.api }) }))
mock.module('expo-router', () => ({
  ...expoRouterMock(),
  useFocusEffect: screenFocusFake().useFocusEffect,
}))
mock.module('../mcp-icons', () => ({ TranscriptMcpMark: Nothing }))
mock.module('../change-body', () => ({ ChangeBody: Nothing }))
mock.module('../tool-picture', () => ({ ToolPicture: Nothing }))
mock.module('react-native', () => ({ ...reactNativeMock(), ScrollView }))
mock.module('lucide-react-native', lucideNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)

const { ToolRowView } = await import('../tool-row')

const running: ToolCall = {
  callId: toCallId('call_1'),
  name: 'bash',
  input: { command: 'bun test' },
  output: undefined,
  modelText: '',
  state: ECallState.Pending,
  note: null,
  at: '2027-01-01T10:00:00.000Z',
  settledAt: null,
  attachments: [],
}

const ended = (args: { stdout: string; exitCode?: number; state?: ECallState }): ToolCall => ({
  ...running,
  output: { stdout: args.stdout, stderr: '', exitCode: args.exitCode ?? 0 },
  modelText: args.stdout,
  state: args.state ?? ECallState.Ok,
  settledAt: '2027-01-01T10:00:03.000Z',
})

const mounted = async (call: ToolCall) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = async (next: ToolCall) => {
    await act(async () => root.render(<ToolRowView call={next} sessionId="ses_1" />))
  }
  await render(call)
  return {
    host,
    render,
    toggle: async () => act(async () => host.querySelector('button')?.click()),
    unmount: async () => act(async () => root.unmount()),
  }
}

const scrolledTo = (offset: number): TScrollEvent => ({
  nativeEvent: {
    contentOffset: { y: offset },
    contentSize: { height: 1000 },
    layoutMeasurement: { height: 240 },
  },
})

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  fake.reset()
  scrollToEnd.mockClear()
  scroll = {}
})

describe('a bash tool row', () => {
  it('subscribes to nothing while closed', async () => {
    const row = await mounted(running)

    expect(fake.subscriptions).toHaveLength(0)
    expect(row.host.textContent).not.toContain('bun test')
    await row.unmount()
  })

  it('subscribes on opening, under the owning session, and stops on closing', async () => {
    const row = await mounted(running)
    await row.toggle()

    expect(fake.subscriptions.map((entry) => entry.input)).toEqual([
      { sessionId: 'ses_1', callId: 'call_1' },
    ])
    expect(row.host.textContent).toContain('$ bun test')
    expect(row.host.textContent).toContain('No output yet')

    await act(async () => fake.print('2 pass'))
    expect(row.host.textContent).toContain('2 pass')
    expect(row.host.textContent).not.toContain('No output yet')

    await row.toggle()
    expect(fake.subscriptions[0]?.closed).toBe(true)
    await row.unmount()
  })

  it('keeps the live text until the final output is there', async () => {
    const row = await mounted(running)
    await row.toggle()
    await act(async () => fake.print('halfway'))

    await row.render({ ...ended({ stdout: '' }), output: { exitCode: 0 } })
    expect(fake.subscriptions[0]?.closed).toBe(true)
    expect(row.host.textContent).toContain('halfway')
    expect(row.host.textContent).not.toContain('No output')

    await row.render(ended({ stdout: 'all done' }))
    expect(row.host.textContent).toContain('all done')
    expect(row.host.textContent).not.toContain('halfway')
    expect(fake.subscriptions).toHaveLength(1)
    await row.unmount()
  })

  it('waits for approval without subscribing', async () => {
    const row = await mounted({ ...running, state: ECallState.AwaitingApproval })
    await row.toggle()

    expect(row.host.textContent).toContain('Waiting to run')
    expect(fake.subscriptions).toHaveLength(0)
    await row.unmount()
  })

  it('opens a finished command on its output without subscribing', async () => {
    const row = await mounted(ended({ stdout: '2 pass' }))
    await row.toggle()

    expect(row.host.textContent).toContain('2 pass')
    expect(row.host.textContent).not.toContain('Exit code')
    expect(fake.subscriptions).toHaveLength(0)
    await row.unmount()
  })

  it('starts a failed command open with its exit code', async () => {
    const row = await mounted(ended({ stdout: '', exitCode: 1, state: ECallState.Failed }))

    expect(row.host.textContent).toContain('$ bun test')
    expect(row.host.textContent).toContain('Exit code 1')
    await row.unmount()
  })

  it('follows new output until the operator scrolls up, and again at the bottom', async () => {
    const row = await mounted(running)
    await row.toggle()
    const grow = async () => act(async () => scroll.onContentSizeChange?.())

    await grow()
    expect(scrollToEnd).toHaveBeenCalledTimes(1)

    scroll.onScrollBeginDrag?.(scrolledTo(760))
    await grow()
    scroll.onScrollEndDrag?.(scrolledTo(720))
    await grow()
    expect(scrollToEnd).toHaveBeenCalledTimes(1)

    scroll.onScrollBeginDrag?.(scrolledTo(720))
    scroll.onScrollEndDrag?.(scrolledTo(760))
    await grow()
    expect(scrollToEnd).toHaveBeenCalledTimes(2)
    await row.unmount()
  })

  it('leaves a command that had already finished at its start', async () => {
    const row = await mounted(ended({ stdout: '2 pass' }))
    await row.toggle()
    await act(async () => scroll.onContentSizeChange?.())

    expect(scrollToEnd).not.toHaveBeenCalled()
    await row.unmount()
  })
})
