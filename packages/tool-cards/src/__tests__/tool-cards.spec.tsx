import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { act, type ReactNode } from 'react'

import { ECallState, EDetail, EGather, ETone, ETargetKind } from '@dltech/atlas-tool-view'
import type { ToolDecision } from '@dltech/atlas-tool-view/react'

import { ToolCallCard, ToolEditCard } from '../tool-call-card'
import { ToolCallLine } from '../tool-call-line'
import { ToolGroupCard } from '../tool-group-card'
import { ToolOutput } from '../tool-output'
import { cloudCardFormatter } from '../cloud/formatter'
import { aDiffView, aReadView, aShellView, anApprovalView } from './fixture'

type CreateRoot = typeof import('react-dom/client').createRoot

let createRoot: CreateRoot

beforeAll(async () => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  createRoot = (await import('react-dom/client')).createRoot
})

afterAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const render = (node: ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  act(() => createRoot(host).render(node))
  return host
}

const click = (element: Element | null | undefined) =>
  act(() => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })

const buttonNamed = (name: string) =>
  [...document.querySelectorAll('button')].find((button) => button.textContent?.includes(name))

describe('ToolCallCard', () => {
  it('shows the running sentence and the shimmer status', () => {
    render(
      <ToolCallCard
        view={aShellView({ state: ECallState.Pending, tone: ETone.Running, live: true })}
        formatter={cloudCardFormatter}
      />,
    )
    expect(document.body.textContent).toContain('Running bun test')
    expect(document.querySelector('[data-slot="trace-line"]')?.getAttribute('data-status')).toBe(
      'running',
    )
    expect(document.querySelector('[data-part="content"]')).toBeNull()
  })

  it('shows a held call as waiting, without the running shimmer', () => {
    render(
      <ToolCallCard
        view={aReadView({
          state: ECallState.Pending,
          tone: ETone.Muted,
          live: true,
          waiting: true,
        })}
        formatter={cloudCardFormatter}
      />,
    )
    expect(document.body.textContent).toContain('Waiting to read src/a.ts')
    expect(document.querySelector('[data-slot="trace-line"]')?.getAttribute('data-status')).toBe(
      'pending',
    )
  })

  it('shows the done sentence and no body when the call has no output', () => {
    render(<ToolCallCard view={aReadView()} formatter={cloudCardFormatter} />)
    expect(document.body.textContent).toContain('Read src/a.ts')
    expect(document.querySelector('[data-part="trigger"]')).toBeNull()
  })

  it('opens a failed call by default and shows its output', () => {
    render(
      <ToolCallCard
        view={aShellView({
          state: ECallState.Failed,
          tone: ETone.Error,
          failed: true,
          detail: { kind: EDetail.Output, lines: ['boom'] },
        })}
        formatter={cloudCardFormatter}
      />,
    )
    expect(document.body.textContent).toContain('Failed to run bun test')
    const content = document.querySelector('[data-part="content"]')
    expect(content?.hasAttribute('hidden')).toBe(false)
    expect(document.body.textContent).toContain('boom')
  })

  it('shows the denied sentence', () => {
    render(
      <ToolCallCard
        view={aShellView({
          state: ECallState.Denied,
          tone: ETone.Denied,
          target: { kind: ETargetKind.Shell, value: 'rm -rf build' },
          label: 'rm -rf build',
        })}
        formatter={cloudCardFormatter}
      />,
    )
    expect(document.body.textContent).toContain('Denied rm -rf build')
  })

  it('keeps a denied call closed', () => {
    render(
      <ToolCallCard
        view={aShellView({
          state: ECallState.Denied,
          tone: ETone.Denied,
          failed: true,
          detail: { kind: EDetail.Reason, lines: ['You denied this command.'] },
        })}
        formatter={cloudCardFormatter}
      />,
    )
    const content = document.querySelector('[data-part="content"]')
    expect(content === null || content.hasAttribute('hidden')).toBe(true)
    expect(
      document.querySelector('[data-slot="trace-line"]')?.getAttribute('data-status'),
    ).not.toBe('error')
  })

  it('wraps a custom title in the title part', () => {
    render(
      <ToolCallCard
        view={aReadView()}
        formatter={cloudCardFormatter}
        title={
          <>
            <span>Paper</span> <span>Get basic info</span>
          </>
        }
      />,
    )
    expect(document.querySelector('[data-part="title"]')?.textContent).toBe('Paper Get basic info')
  })

  it('answers an approval through onDecision', () => {
    const decisions: ToolDecision[] = []
    const onDecision = mock((decision: ToolDecision) => decisions.push(decision))
    render(<ToolCallCard view={anApprovalView()} onDecision={onDecision} />)
    expect(document.body.textContent).toContain('Approve')
    click(buttonNamed('Approve'))
    expect(decisions).toHaveLength(1)
    expect(decisions[0]?.approved).toBe(true)
    expect(decisions[0]?.approval.approvalId).toBe('appr_1')
  })

  it('denies an approval through onDecision', () => {
    const decisions: ToolDecision[] = []
    render(
      <ToolCallCard view={anApprovalView()} onDecision={(decision) => decisions.push(decision)} />,
    )
    click(buttonNamed('Deny'))
    expect(decisions[0]?.approved).toBe(false)
  })

  it('keeps an edit closed over its diff until its line is clicked', () => {
    render(<ToolCallCard view={aDiffView()} formatter={cloudCardFormatter} />)
    const content = () => document.querySelector('[data-part="content"]')
    expect(document.body.textContent).toContain('Edited src/a.ts')
    expect(document.querySelector('[data-part="stats"]')?.textContent).toBe(
      cloudCardFormatter.stats(aDiffView()),
    )
    expect(content()?.hasAttribute('hidden')).toBe(true)

    click(document.querySelector('[data-part="trigger"]'))
    expect(content()?.hasAttribute('hidden')).toBe(false)
    expect(document.querySelector('[data-diff-viewer]')).not.toBeNull()
  })

  it('opens an edit on its diff when the caller asks for it', () => {
    render(<ToolCallCard view={aDiffView()} formatter={cloudCardFormatter} defaultOpen />)
    expect(document.querySelector('[data-part="content"]')?.hasAttribute('hidden')).toBe(false)
  })

  it('uses outputText over the view lines', () => {
    render(
      <ToolCallCard
        view={aReadView({ detail: { kind: EDetail.File, lines: ['from view'] } })}
        formatter={cloudCardFormatter}
        outputText="clipped"
      />,
    )
    expect(document.body.textContent).toContain('clipped')
    expect(document.body.textContent).not.toContain('from view')
  })
})

describe('ToolCallLine and ToolEditCard', () => {
  it('draws a bare line with the formatter title', () => {
    render(<ToolCallLine view={aReadView()} formatter={cloudCardFormatter} />)
    expect(document.body.textContent).toContain('Read src/a.ts')
  })

  it('draws the edit diff under the line', () => {
    render(<ToolEditCard view={aDiffView()} formatter={cloudCardFormatter} />)
    expect(document.body.textContent).toContain('old line')
    expect(document.body.textContent).toContain('new line')
    expect(document.querySelector('[data-diff-viewer]')).not.toBeNull()
  })
})

describe('ToolOutput', () => {
  it('renders nothing for an empty output', () => {
    render(<ToolOutput view={aReadView()} />)
    expect(document.body.textContent).toBe('')
  })
})

describe('ToolGroupCard', () => {
  it('titles the group from the formatter and counts failures', () => {
    render(
      <ToolGroupCard
        views={[
          aReadView(),
          aShellView({
            state: ECallState.Failed,
            tone: ETone.Error,
            failed: true,
            gather: EGather.Run,
          }),
        ]}
        failures={1}
      />,
    )
    expect(document.body.textContent).toContain('Read 1 file, ran 1 command')
    expect(document.body.querySelector('[aria-label="1 failed"]')).not.toBeNull()
  })

  it('adds the measure without the formatter leading comma', () => {
    render(<ToolGroupCard views={[aReadView({ gather: EGather.Read, metric: 1 })]} />)
    expect(document.body.textContent).toContain('1 file')
    expect(document.body.textContent).not.toContain(' ,')
  })
})
