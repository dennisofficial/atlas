import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'

import type { Attachment } from '@dltech/atlas-core'

import { emptyFileViewer, paneValueFixture } from '../../../sessions/panel/__tests__/fixture'
import type { SessionFileTarget } from '../../../sessions/panel/context-viewer-state'
import { SessionPaneProvider } from '../../../sessions/panel/pane-value'
import { EAttachmentSourceState, type AttachmentSourceQuery } from '../../data/use-attachment-views'
import { ETranscriptKind } from '../../data/transcript-items'
import { ESegmentKind, type MessageSegment } from '../../data/transcript-turns'
import { CapturedSourcesProvider } from '../captured-sources'
import { ReportMessage } from '../transcript-reports'
import { LiveFileFallbackProvider } from '../live-file-fallback'
import { TranscriptMarkdown } from '../transcript-markdown'
import { SegmentView } from '../transcript-segment'

const CONTEXT_FILE = '/atlas/home/context/artifacts/audit-log.md'

const attachment: Attachment = {
  id: 'att_1',
  name: 'audit-log.md',
  mediaType: 'text/markdown',
  size: 1,
  source: CONTEXT_FILE,
  content: { store: 'media', hash: 'a'.repeat(64) },
}

const queryOf = (status: EAttachmentSourceState): AttachmentSourceQuery => ({
  statusOf: () => status,
  retry: () => undefined,
  renew: async () => undefined,
})

const paneWith = (open: (target: SessionFileTarget) => void) =>
  paneValueFixture({ fileViewer: emptyFileViewer({ open }) })

const mount = async (element: ReactElement) => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(element)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return container
}

const click = async (element: Element | null): Promise<boolean> => {
  let propagated = true
  await act(async () => {
    propagated =
      element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) ?? true
  })
  return propagated
}

const messageSegment = (args: { text: string; sender?: string }): MessageSegment => ({
  kind: ESegmentKind.Message,
  id: 'seg_1',
  final: true,
  item: {
    kind: ETranscriptKind.Agent,
    id: 'evt_1',
    text: args.text,
    streaming: false,
    ...(args.sender === undefined ? {} : { sender: args.sender }),
  },
})

const markdownOf = (path: string) => `See [the log](${path}).`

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

describe('TranscriptLocalFile live fallback', () => {
  it('opens an uncached same-session file in the main viewer, labelled as not cached', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const container = await mount(
      <SessionPaneProvider value={paneWith(open)}>
        <TranscriptMarkdown>{markdownOf(CONTEXT_FILE)}</TranscriptMarkdown>
      </SessionPaneProvider>,
    )
    const action = container.querySelector<HTMLButtonElement>(
      '[data-slot="local-file-live"] button',
    )

    expect(action).not.toBeNull()
    expect(action?.getAttribute('href')).toBeNull()
    expect(action?.getAttribute('title')).toBe('Open current file')
    expect(container.textContent).toContain('(not cached)')

    expect(await click(action)).toBe(false)

    expect(open).toHaveBeenCalledWith({ kind: 'context', path: 'artifacts/audit-log.md' })
  })

  it('keeps a known pending capture away from the live viewer', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const container = await mount(
      <SessionPaneProvider value={paneWith(open)}>
        <CapturedSourcesProvider
          attachments={[attachment]}
          views={[{ id: 'att_1', name: 'audit-log.md' }]}
          query={queryOf(EAttachmentSourceState.Loading)}
        >
          <TranscriptMarkdown>{markdownOf(CONTEXT_FILE)}</TranscriptMarkdown>
        </CapturedSourcesProvider>
      </SessionPaneProvider>,
    )

    expect(container.querySelector('[data-slot="local-file-live"]')).toBeNull()
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).toContain('(loading)')
    expect(open).not.toHaveBeenCalled()
  })

  it('keeps a known failed capture retryable instead of falling back', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const container = await mount(
      <SessionPaneProvider value={paneWith(open)}>
        <CapturedSourcesProvider
          attachments={[attachment]}
          views={[{ id: 'att_1', name: 'audit-log.md' }]}
          query={queryOf(EAttachmentSourceState.Failed)}
        >
          <TranscriptMarkdown>{markdownOf(CONTEXT_FILE)}</TranscriptMarkdown>
        </CapturedSourcesProvider>
      </SessionPaneProvider>,
    )

    expect(container.querySelector('[data-slot="local-file-live"]')).toBeNull()
    expect(container.textContent).toContain('(could not load)')
    expect(container.textContent).toContain('Retry')
    expect(open).not.toHaveBeenCalled()
  })

  it('never resolves a detached sender path in the receiver pane', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const container = await mount(
      <SessionPaneProvider value={paneWith(open)}>
        <SegmentView
          segment={messageSegment({ text: markdownOf(CONTEXT_FILE), sender: 'From Fix login' })}
          now={0}
          onOpenChanges={null}
          resume={null}
        />
      </SessionPaneProvider>,
    )

    expect(container.textContent).toContain('(not cached)')
    expect(container.querySelector('[data-slot="local-file-live"]')).toBeNull()
    expect(open).not.toHaveBeenCalled()
  })

  it('never resolves a report path in the receiver pane', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const container = await mount(
      <SessionPaneProvider value={paneWith(open)}>
        <ReportMessage
          item={{
            kind: ETranscriptKind.Report,
            id: 'evt_8',
            agentId: 'thr_child',
            agentType: 'explore',
            intent: 'vault audit',
            elapsed: '5s',
            failed: false,
            report: markdownOf(CONTEXT_FILE),
          }}
          now={0}
          onOpenAgent={null}
        />
      </SessionPaneProvider>,
    )

    expect(container.textContent).toContain('(not cached)')
    expect(container.querySelector('[data-slot="local-file-live"]')).toBeNull()
    expect(open).not.toHaveBeenCalled()
  })

  it('lets a provider keep the generic behaviour for a caller that allows it', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const container = await mount(
      <SessionPaneProvider value={paneWith(open)}>
        <LiveFileFallbackProvider allow>
          <TranscriptMarkdown>{markdownOf(CONTEXT_FILE)}</TranscriptMarkdown>
        </LiveFileFallbackProvider>
      </SessionPaneProvider>,
    )

    expect(await click(container.querySelector('[data-slot="local-file-live"] button'))).toBe(false)
    expect(open).toHaveBeenCalledTimes(1)
  })
})
