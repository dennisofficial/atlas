import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { act, createElement, type ReactNode } from 'react'

import { aCall } from '../../tools/__tests__/fixture'
import { ECallState } from '../../tool-runs'
import { toolViewOf } from '../../view/tool-view'
import type { ToolDecision } from '../../react/context'
import type { ToolFormatter } from '../../react/formatter'
import { Slot } from '../slot'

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

const readView = () =>
  toolViewOf({
    call: aCall({ name: 'read', input: { path: 'src/a.ts' }, output: { path: 'src/a.ts' } }),
  })

const approvalView = () =>
  toolViewOf({
    call: aCall({
      name: 'bash',
      input: { command: 'bun run release' },
      state: ECallState.AwaitingApproval,
      approvalId: 'approval-9',
    }),
  })

const byTestId = (testId: string): HTMLElement | null =>
  host.querySelector(`[data-testid="${testId}"]`)

describe('native parts', () => {
  it('names the trigger for a screen reader and toggles the content', () => {
    render(
      <ToolCall.Root view={readView()}>
        <ToolCall.Trigger>
          <ToolCall.Title />
        </ToolCall.Trigger>
        <ToolCall.Content>
          <ToolCall.Output />
        </ToolCall.Content>
      </ToolCall.Root>,
    )

    const trigger = byTestId('tool-trigger-read:ok:ok') as HTMLElement
    expect(trigger.getAttribute('role')).toBe('button')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-label')).toBe('Read src/a.ts')
    expect(host.textContent).toContain('Read src/a.ts')

    act(() => {
      trigger.click()
    })

    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(byTestId('tool-content-read:ok:ok')).not.toBeNull()
  })

  it('keeps a controlled state from the consumer', () => {
    const changes: boolean[] = []
    const handleOpenChange = (open: boolean) => {
      changes.push(open)
    }

    render(
      <ToolCall.Root view={readView()} open={false} onOpenChange={handleOpenChange}>
        <ToolCall.Trigger>
          <span>{'Open'}</span>
        </ToolCall.Trigger>
        <ToolCall.Content>
          <span>{'body'}</span>
        </ToolCall.Content>
      </ToolCall.Root>,
    )

    act(() => {
      ;(byTestId('tool-trigger-read:ok:ok') as HTMLElement).click()
    })

    expect(changes).toEqual([true])
    expect(byTestId('tool-content-read:ok:ok')).toBeNull()
  })

  it('sends the approval with its exact input', () => {
    const decisions: ToolDecision[] = []

    render(
      <ToolCall.Root
        view={approvalView()}
        onDecision={(decision) => {
          decisions.push(decision)
        }}
      >
        <ToolCall.Approval />
        <ToolCall.Approve />
        <ToolCall.Deny />
      </ToolCall.Root>,
    )

    expect(byTestId('tool-approval-shell:awaiting-approval:running')?.textContent).toBe(
      'Waiting on you bun run release',
    )

    act(() => {
      ;(byTestId('tool-approve-shell:awaiting-approval:running') as HTMLElement).click()
    })

    expect(decisions[0]?.approved).toBe(true)
    expect(decisions[0]?.approval.approvalId).toBe('approval-9')
    expect(decisions[0]?.approval.input).toEqual({ command: 'bun run release' })
  })

  it('takes its words from the formatter', () => {
    const formatter: ToolFormatter = {
      title: () => 'native title',
      target: () => 'native target',
      stats: () => 'native stats',
      state: () => 'native state',
      measure: () => 'native measure',
      sentence: () => 'native sentence',
      group: () => 'native group',
      elapsed: () => 'native elapsed',
    }

    render(
      <ToolGroup.Root views={[readView()]} formatter={formatter}>
        <ToolGroup.Summary />
        <ToolCall.Root view={readView()}>
          <ToolCall.Trigger>
            <ToolCall.Title />
            <ToolCall.Stats />
          </ToolCall.Trigger>
        </ToolCall.Root>
      </ToolGroup.Root>,
    )

    expect(host.textContent).toContain('native sentence')
    expect(host.textContent).toContain('native title')
    expect(host.textContent).toContain('native stats')
  })

  it('names a diff line for a render prop', () => {
    const view = toolViewOf({
      call: aCall({
        name: 'edit',
        input: { path: 'src/a.ts' },
        output: {
          path: 'src/a.ts',
          diff: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-old\n+new\n',
        },
      }),
    })

    render(
      <ToolCall.Root view={view}>
        <ToolCall.Diff renderLine={(line) => <span data-line={line.kind}>{line.text}</span>} />
      </ToolCall.Root>,
    )

    const lines = [...host.querySelectorAll('[data-line]')]
    expect(lines.map((line) => line.getAttribute('data-line'))).toEqual(['removed', 'added'])
    expect(lines.map((line) => line.textContent)).toEqual(['old', 'new'])
  })

  it('renders a text part into the consumer element with asChild', () => {
    const OwnText = (props: { children?: ReactNode; tone?: string }) =>
      createElement('b', { 'data-own': 'true', 'data-tone': props.tone }, props.children)

    render(
      <ToolCall.Root view={readView()}>
        <ToolCall.Trigger>
          <ToolCall.Title asChild>
            <OwnText tone="custom" />
          </ToolCall.Title>
        </ToolCall.Trigger>
      </ToolCall.Root>,
    )

    const own = host.querySelector('[data-own]') as HTMLElement
    expect(own.textContent).toBe('Read src/a.ts')
    expect(own.getAttribute('data-tone')).toBe('custom')
  })

  it('merges the part style under the consumer style and runs both handlers', () => {
    const seen: string[] = []
    const Own = (props: { style?: unknown; onPress?: () => void }) =>
      createElement('i', {
        'data-style': JSON.stringify(props.style),
        onClick: () => props.onPress?.(),
      })

    render(
      <Slot style={{ color: 'part' }} onPress={() => seen.push('part')}>
        <Own style={{ color: 'own' }} onPress={() => seen.push('own')} />
      </Slot>,
    )

    const own = host.querySelector('i') as HTMLElement
    expect(JSON.parse(own.getAttribute('data-style') ?? 'null')).toEqual([
      { color: 'part' },
      { color: 'own' },
    ])
    act(() => {
      own.click()
    })
    expect(seen).toEqual(['part', 'own'])
  })
})
