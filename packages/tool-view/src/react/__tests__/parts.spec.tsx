import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { act, type ReactNode } from 'react'

import { aCall } from '../../tools/__tests__/fixture'
import { ECallState } from '../../tool-runs'
import { toolViewOf } from '../../view/tool-view'
import type { ToolDecision } from '../context'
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
}

const readView = () =>
  toolViewOf({
    call: aCall({ name: 'read', input: { path: 'src/a.ts' }, output: { path: 'src/a.ts' } }),
  })

const commandView = () =>
  toolViewOf({
    call: aCall({
      name: 'bash',
      input: { command: 'bun test' },
      output: { command: 'bun test', stdout: 'ok', exitCode: 0 },
    }),
  })

const approvalView = () =>
  toolViewOf({
    call: aCall({
      name: 'bash',
      input: { command: 'bun run release' },
      state: ECallState.AwaitingApproval,
      approvalId: 'approval-7',
    }),
  })

const query = (selector: string): HTMLElement | null => host.querySelector(selector)

describe('web parts', () => {
  it('draws the formatter text and the call traits', () => {
    render(
      <ToolCall.Root view={readView()}>
        <ToolCall.Trigger>
          <ToolCall.Title />
          <ToolCall.Stats />
        </ToolCall.Trigger>
        <ToolCall.Content>
          <span>{'body'}</span>
        </ToolCall.Content>
      </ToolCall.Root>,
    )

    expect(query('[data-part="title"]')?.textContent).toBe('Read src/a.ts')
    expect(query('[data-part="stats"]')?.textContent).toBe('0 l')
    const call = query('[data-part="tool-call"]')
    expect(call?.getAttribute('data-kind')).toBe('read')
    expect(call?.getAttribute('data-state')).toBe('ok')
    expect(call?.getAttribute('data-tone')).toBe('ok')
  })

  it('opens and closes from the trigger with the right aria', () => {
    render(
      <ToolCall.Root view={readView()}>
        <ToolCall.Trigger>
          <span>{'Open'}</span>
        </ToolCall.Trigger>
        <ToolCall.Content>
          <span>{'body'}</span>
        </ToolCall.Content>
      </ToolCall.Root>,
    )

    const trigger = query('[data-part="trigger"]') as HTMLButtonElement
    const content = query('[data-part="content"]') as HTMLElement
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-controls')).toBe(content.id)
    expect(content.hidden).toBe(true)

    act(() => {
      trigger.click()
    })

    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(content.hidden).toBe(false)
  })

  it('respects a controlled open state', () => {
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

    const trigger = query('[data-part="trigger"]') as HTMLButtonElement
    act(() => {
      trigger.click()
    })

    expect(changes).toEqual([true])
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('merges the trigger onto a child element with asChild', () => {
    render(
      <ToolCall.Root view={readView()}>
        <ToolCall.Trigger asChild className="mine">
          <a href="#x">
            <span>{'child'}</span>
          </a>
        </ToolCall.Trigger>
        <ToolCall.Content>
          <span>{'body'}</span>
        </ToolCall.Content>
      </ToolCall.Root>,
    )

    const child = host.querySelector('a')
    expect(child?.textContent).toBe('child')
    expect(child?.className).toBe('mine')
    expect(child?.getAttribute('aria-expanded')).toBe('false')

    act(() => {
      child?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(child?.getAttribute('aria-expanded')).toBe('true')
  })

  it('hands the approval and its exact input to the decision', () => {
    const decisions: ToolDecision[] = []
    const handleDecision = (decision: ToolDecision) => {
      decisions.push(decision)
    }

    render(
      <ToolCall.Root view={approvalView()} onDecision={handleDecision}>
        <ToolCall.Approval />
        <ToolCall.Approve>
          <span>{'Approve'}</span>
        </ToolCall.Approve>
        <ToolCall.Deny>
          <span>{'Deny'}</span>
        </ToolCall.Deny>
      </ToolCall.Root>,
    )

    expect(query('[data-part="approval"]')?.textContent).toBe('Waiting on you bun run release')
    act(() => {
      ;(query('[data-part="approve"]') as HTMLButtonElement).click()
    })
    act(() => {
      ;(query('[data-part="deny"]') as HTMLButtonElement).click()
    })

    expect(decisions.map((decision) => decision.approved)).toEqual([true, false])
    expect(decisions[0]?.approval.approvalId).toBe('approval-7')
    expect(decisions[0]?.approval.input).toEqual({ command: 'bun run release' })
  })

  it('lets a consumer replace every word', () => {
    const formatter: ToolFormatter = {
      title: () => 'custom title',
      target: () => 'custom target',
      stats: () => 'custom stats',
      state: () => 'custom state',
      measure: () => 'custom measure',
      sentence: () => 'custom sentence',
      elapsed: () => 'custom elapsed',
    }

    render(
      <ToolGroup.Root views={[readView()]} formatter={formatter}>
        <ToolGroup.Summary />
        <ToolGroup.Measure />
        <ToolCall.Root view={commandView()}>
          <ToolCall.Title />
          <ToolCall.Stats />
        </ToolCall.Root>
      </ToolGroup.Root>,
    )

    expect(query('[data-part="group-summary"]')?.textContent).toBe('custom sentence')
    expect(query('[data-part="group-measure"]')?.textContent).toBe('custom measure')
    expect(query('[data-part="title"]')?.textContent).toBe('custom title')
    expect(query('[data-part="stats"]')?.textContent).toBe('custom stats')
  })

  it('draws a diff as typed lines', () => {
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
        <ToolCall.Diff />
      </ToolCall.Root>,
    )

    const lines = [...host.querySelectorAll('[data-part="diff-line"]')]
    expect(lines.map((line) => line.getAttribute('data-line'))).toEqual(['removed', 'added'])
  })

  it('draws the last lines of an output on request', () => {
    const view = toolViewOf({
      call: aCall({ name: 'bash', input: { command: 'ls' }, output: { stdout: 'a\nb\nc' } }),
    })

    render(
      <ToolCall.Root view={view}>
        <ToolCall.Output excerpt={2} />
      </ToolCall.Root>,
    )

    expect(query('[data-part="output"]')?.textContent).toBe('b\nc')
  })
})
