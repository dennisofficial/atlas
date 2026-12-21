import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { act, createElement, type ReactNode } from 'react'

import { ECallState } from '../../tool-runs'
import { aCall } from '../../tools/__tests__/fixture'
import { cloudFormatter, type ToolFormatter } from '../../react/formatter'
import { toolViewOf } from '../../view/tool-view'

type PressableProps = {
  children?: ReactNode
  onPress?: (event: unknown) => void
  accessibilityRole?: string
  accessibilityState?: { expanded?: boolean; disabled?: boolean }
  accessibilityLabel?: string
  disabled?: boolean
  testID?: string
}

mock.module('react-native', () => ({
  Pressable: (props: PressableProps) =>
    createElement(
      'div',
      {
        role: props.accessibilityRole,
        'aria-expanded': props.accessibilityState?.expanded,
        'aria-disabled': props.accessibilityState?.disabled,
        'aria-label': props.accessibilityLabel,
        'data-testid': props.testID,
        onClick: () => props.onPress?.({}),
      },
      props.children,
    ),
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  Text: (props: { children?: ReactNode }) => createElement('span', null, props.children),
  View: (props: { children?: ReactNode; testID?: string; accessibilityLabel?: string }) =>
    createElement(
      'div',
      { 'data-testid': props.testID, 'aria-label': props.accessibilityLabel },
      props.children,
    ),
}))

const { ToolCall, ToolGroup } = await import('../index')

type CreateRoot = typeof import('react-dom/client').createRoot

let createRoot: CreateRoot
let host: HTMLElement

beforeAll(async () => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const client = await import('react-dom/client')
  createRoot = client.createRoot
})

afterAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false
  await GlobalRegistrator.unregister()
})

function render(node: ReactNode) {
  host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => {
    root.render(node)
  })
  return root
}

const byTestId = (testId: string): HTMLElement | null =>
  host.querySelector(`[data-testid="${testId}"]`)

const runningView = () =>
  toolViewOf({
    call: aCall({ name: 'bash', input: { command: 'printf hello' }, state: ECallState.Pending }),
  })

const failedView = () =>
  toolViewOf({
    call: aCall({
      name: 'bash',
      input: { command: 'printf hello' },
      state: ECallState.Failed,
      note: 'oops',
    }),
  })

const row = (view: ReturnType<typeof runningView>) => (
  <ToolCall.Root view={view} defaultOpen={view.state === ECallState.Failed}>
    <ToolCall.Trigger>
      <ToolCall.Title />
    </ToolCall.Trigger>
    <ToolCall.Content>
      <span>{'oops'}</span>
    </ToolCall.Content>
  </ToolCall.Root>
)

describe('native row transitions', () => {
  it('opens when a failure arrives after the row mounted running', () => {
    const root = render(row(runningView()))
    act(() => {
      root.render(row(failedView()))
    })

    expect(byTestId('tool-trigger-shell:failed:error')?.getAttribute('aria-expanded')).toBe('true')
  })

  it('takes the group label from the formatter', () => {
    const formatter: ToolFormatter = {
      ...cloudFormatter,
      sentence: () => 'ein Aufruf',
      group: (views) => `${views.length} Werkzeugaufrufe`,
    }

    render(
      <ToolGroup.Root
        views={[toolViewOf({ call: aCall({ name: 'read', input: {} }) })]}
        formatter={formatter}
      >
        <ToolGroup.Summary />
      </ToolGroup.Root>,
    )

    expect(byTestId('tool-group')?.getAttribute('aria-label')).toBe('1 Werkzeugaufrufe')
  })
})
