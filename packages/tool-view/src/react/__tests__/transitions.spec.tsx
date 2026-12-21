import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { act, type ReactNode } from 'react'

import { ECallState } from '../../tool-runs'
import { aCall } from '../../tools/__tests__/fixture'
import { toolViewOf } from '../../view/tool-view'
import { ToolCall, ToolGroup, type ToolFormatter } from '../index'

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

const query = (selector: string): HTMLElement | null => host.querySelector(selector)

const readView = () => toolViewOf({ call: aCall({ name: 'read', input: { path: 'src/a.ts' } }) })

const approvalView = () =>
  toolViewOf({
    call: aCall({
      name: 'bash',
      input: { command: 'bun run release' },
      state: ECallState.AwaitingApproval,
      approvalId: 'approval-7',
    }),
  })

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
    <ToolCall.Trigger>{'Open'}</ToolCall.Trigger>
    <ToolCall.Content>{'oops'}</ToolCall.Content>
  </ToolCall.Root>
)

describe('web row transitions', () => {
  it('opens when a failure arrives after the row mounted running', () => {
    const root = render(row(runningView()))
    act(() => {
      root.render(row(failedView()))
    })

    expect(query('[data-part="trigger"]')?.getAttribute('aria-expanded')).toBe('true')
  })

  it('stops auto-opening once the person chose a state', () => {
    const root = render(row(runningView()))
    act(() => {
      ;(query('[data-part="trigger"]') as HTMLButtonElement).click()
    })
    act(() => {
      ;(query('[data-part="trigger"]') as HTMLButtonElement).click()
    })
    act(() => {
      root.render(row(failedView()))
    })

    expect(query('[data-part="trigger"]')?.getAttribute('aria-expanded')).toBe('false')
  })

  it('runs the consumer click handler before answering an approval', () => {
    const seen: string[] = []

    render(
      <ToolCall.Root view={approvalView()} onDecision={() => seen.push('decision')}>
        <ToolCall.Approve onClick={() => seen.push('click')}>Allow</ToolCall.Approve>
      </ToolCall.Root>,
    )

    act(() => {
      ;(query('[data-part="approve"]') as HTMLButtonElement).click()
    })

    expect(seen).toEqual(['click', 'decision'])
  })

  it('merges a parent style with the child style instead of replacing it', () => {
    const formatter: ToolFormatter = {
      title: () => 'title',
      target: () => 'target',
      stats: () => 'stats',
      state: () => 'state',
      measure: () => 'measure',
      sentence: () => 'sentence',
      group: () => 'group',
      elapsed: () => 'elapsed',
    }

    render(
      <ToolGroup.Root views={[readView()]} formatter={formatter}>
        <ToolCall.Root view={readView()}>
          <ToolCall.Title asChild style={{ color: 'red' }}>
            <span style={{ fontWeight: 700 }}>own</span>
          </ToolCall.Title>
        </ToolCall.Root>
      </ToolGroup.Root>,
    )

    const title = query('[data-part="title"]') as HTMLElement
    expect(title.style.color).toBe('red')
    expect(title.style.fontWeight).toBe('700')
  })

  it('shows an expanded body under the documented selector', () => {
    const style = document.createElement('style')
    style.textContent =
      '[data-part="tool-call"][data-open] .tool-body { display: block; } .tool-body { display: none; }'
    document.head.append(style)

    render(
      <ToolCall.Root view={readView()}>
        <ToolCall.Trigger>{'Toggle'}</ToolCall.Trigger>
        <ToolCall.Content className="tool-body">{'Output'}</ToolCall.Content>
      </ToolCall.Root>,
    )

    act(() => {
      ;(query('[data-part="trigger"]') as HTMLButtonElement).click()
    })

    try {
      expect(getComputedStyle(query('.tool-body') as Element).display).not.toBe('none')
    } finally {
      style.remove()
    }
  })
})
