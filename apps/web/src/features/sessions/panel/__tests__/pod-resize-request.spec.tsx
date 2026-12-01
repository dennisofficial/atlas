import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { EPodState } from '@dltech/atlas-ui/ai/pod-status-chip'

import {
  POD_RESIZE_TIMEOUT_MESSAGE,
  podResizeSettledBy,
  podSectionWithRequestOf,
  type PodResizeRequest,
  podSectionViewOf,
} from '@dltech/atlas-session-details'
import { PodPaneSection } from '../details/pod-section'
import { usePodResizeRequest } from '../details/use-pod-resize-request'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const request: PodResizeRequest = { shape: { vcpus: 8, memoryGb: 64 }, whenIdle: false }

const view = podSectionViewOf({
  pod: {
    shape: { vcpus: 4, memoryGb: 16 },
    phase: 'steady',
    sizing: { cap: 8, offered: [{ vcpus: 4, memoryGb: 16 }, request.shape] },
    diskGb: 20,
  },
  live: true,
})

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))

type Handle = ReturnType<typeof usePodResizeRequest>

const mountHook = async (args: {
  send: (r: PodResizeRequest) => Promise<void>
  timeoutMs: number
}) => {
  const { createRoot } = await import('react-dom/client')
  const handle: { current: Handle | undefined } = { current: undefined }
  function Probe() {
    handle.current = usePodResizeRequest(args)
    return null
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<Probe />))
  const current = () => {
    if (handle.current === undefined) throw new Error('hook not mounted')
    return handle.current
  }
  return { current, unmount: () => act(async () => root.unmount()) }
}

describe('usePodResizeRequest', () => {
  it('is sending until the command answers, then idle', async () => {
    let answer: () => void = () => undefined
    const send = mock(() => new Promise<void>((resolve) => (answer = resolve)))
    const hook = await mountHook({ send, timeoutMs: 1_000 })
    await act(async () => hook.current().request(request))
    expect(hook.current().state).toEqual({ phase: 'sending', request })
    await act(async () => answer())
    expect(hook.current().state).toEqual({ phase: 'idle' })
    await hook.unmount()
  })

  it('fails with the timeout message when no answer comes', async () => {
    const send = mock(() => new Promise<void>(() => undefined))
    const hook = await mountHook({ send, timeoutMs: 10 })
    await act(async () => hook.current().request(request))
    await wait(30)
    expect(hook.current().state).toEqual({
      phase: 'failed',
      request,
      error: POD_RESIZE_TIMEOUT_MESSAGE,
    })
    await hook.unmount()
  })

  it('fails with the error the command rejects with', async () => {
    const send = mock(() => Promise.reject(new Error('try_again')))
    const hook = await mountHook({ send, timeoutMs: 1_000 })
    await act(async () => hook.current().request(request))
    expect(hook.current().state).toEqual({ phase: 'failed', request, error: 'try_again' })
    await hook.unmount()
  })

  it('re-sends the failed request on retry and clears once it answers', async () => {
    const send = mock<(r: PodResizeRequest) => Promise<void>>()
      .mockRejectedValueOnce(new Error('try_again'))
      .mockResolvedValueOnce(undefined)
    const hook = await mountHook({ send, timeoutMs: 1_000 })
    await act(async () => hook.current().request(request))
    await act(async () => hook.current().retry())
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1]?.[0]).toEqual(request)
    expect(hook.current().state).toEqual({ phase: 'idle' })
    await hook.unmount()
  })

  it('clears a late answer after a timeout and ignores a dismissed request', async () => {
    let answer: () => void = () => undefined
    const send = mock(() => new Promise<void>((resolve) => (answer = resolve)))
    const hook = await mountHook({ send, timeoutMs: 10 })
    await act(async () => hook.current().request(request))
    await wait(30)
    await act(async () => answer())
    expect(hook.current().state).toEqual({ phase: 'idle' })
    await act(async () => hook.current().request(request))
    await act(async () => hook.current().dismiss())
    await act(async () => answer())
    expect(hook.current().state).toEqual({ phase: 'idle' })
    await hook.unmount()
  })
})

describe('podSectionWithRequestOf', () => {
  it('shows the requested size as pending while sending', () => {
    const next = podSectionWithRequestOf({ view, state: { phase: 'sending', request } })
    expect(next.pendingShape).toEqual(request.shape)
    expect(next.resizeError).toBeUndefined()
    const html = renderToStaticMarkup(
      <PodPaneSection
        {...next}
        series={[]}
        agent37={false}
        power={{
          state: { phase: 'awake' },
          message: undefined,
          sleep: () => undefined,
          forceSleep: () => undefined,
          wake: () => undefined,
          cancel: () => undefined,
        }}
        onStart={() => undefined}
        onStop={() => undefined}
        onConfirm={() => undefined}
        onCancel={() => undefined}
        onResize={() => undefined}
        onResizeNow={() => Promise.resolve()}
        onCancelResize={() => Promise.resolve()}
        onGrowDisk={() => undefined}
      />,
    )
    expect(html).toContain('Resizing…')
    expect(html).toContain('disabled')
  })

  it('names the failure with a retry and a dismiss', () => {
    const next = podSectionWithRequestOf({
      view,
      state: { phase: 'failed', request, error: POD_RESIZE_TIMEOUT_MESSAGE },
    })
    const html = renderToStaticMarkup(
      <PodPaneSection
        {...next}
        state={EPodState.Running}
        series={[]}
        agent37={false}
        power={{
          state: { phase: 'awake' },
          message: undefined,
          sleep: () => undefined,
          forceSleep: () => undefined,
          wake: () => undefined,
          cancel: () => undefined,
        }}
        onStart={() => undefined}
        onStop={() => undefined}
        onConfirm={() => undefined}
        onCancel={() => undefined}
        onResize={() => undefined}
        onResizeNow={() => Promise.resolve()}
        onCancelResize={() => Promise.resolve()}
        onGrowDisk={() => undefined}
        onDismissResizeError={() => undefined}
      />,
    )
    expect(html).toContain(`Could not resize the pod. ${POD_RESIZE_TIMEOUT_MESSAGE}`)
    expect(html).toContain('Retry')
    expect(html).toContain('Dismiss')
  })

  it('marks the disk a request grows to', () => {
    const next = podSectionWithRequestOf({
      view,
      state: { phase: 'sending', request: { shape: view.shape, diskGb: 40, whenIdle: false } },
    })
    expect(next.pendingDiskGb).toBe(40)
  })
})

describe('podResizeSettledBy', () => {
  it('settles once the server records the requested size as pending or applied', () => {
    expect(podResizeSettledBy({ request, view })).toBe(false)
    expect(podResizeSettledBy({ request, view: { ...view, pendingShape: request.shape } })).toBe(
      true,
    )
    expect(podResizeSettledBy({ request, view: { ...view, shape: request.shape } })).toBe(true)
  })

  it('settles a disk request once the disk reaches the size', () => {
    const grow = { shape: view.shape, diskGb: 40, whenIdle: false }
    expect(podResizeSettledBy({ request: grow, view })).toBe(false)
    expect(podResizeSettledBy({ request: grow, view: { ...view, diskGb: 40 } })).toBe(true)
  })
})
