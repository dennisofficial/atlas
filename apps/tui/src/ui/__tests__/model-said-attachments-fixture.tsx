import { createTestRenderer } from '@opentui/core/testing'
import { createRoot } from '@opentui/react'
import { testRender } from '@opentui/react/test-utils'
import { act, type ReactNode } from 'react'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import type { ModelSaidEntry } from '@dltech/atlas-client/transcript'
import { EAuthor, EEntryKind } from '../../store'
import { ModelSaidBlock } from '../components/blocks/model-said-block'
import { EntryView } from '../components/entry-view'
import { installLinkClickOpen } from '../link-click'
import { bindPathLinks } from '../path-links'
import { teardown } from '../markdown/__tests__/harness'

export const WIDE = { width: 120, height: 30 }

export const SESSION = 'session-1'

export const HASH = 'a'.repeat(64)

export const destination = 'file:///atlas/home/context/artifacts/build.log'
export const imageDestination = '/atlas/home/chart.png'
export const capturedDestination = 'file:///tmp/report.md'

export const log: Attachment = {
  id: 'up_1',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 24,
  source: destination,
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'a/build.log' },
}

export const chart: Attachment = {
  id: 'media_1',
  name: 'chart.png',
  mediaType: 'image/png',
  size: 4096,
  source: imageDestination,
  reference: true,
  content: { store: EAttachmentStore.Media, hash: HASH },
}

export const report: Attachment = {
  id: 'up_report',
  name: 'report.md',
  mediaType: 'text/markdown',
  size: 12,
  source: capturedDestination,
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_report', pathname: 'a/report.md' },
}

export const reply = (over: Partial<ModelSaidEntry> = {}): ModelSaidEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key: 'm1',
  text: `the failing run: [build.log](${destination})`,
  streaming: false,
  interrupted: false,
  muted: false,
  ...over,
})

export const reportReply = (over: Partial<ModelSaidEntry> = {}): ModelSaidEntry =>
  reply({ text: `captured [report](${capturedDestination})`, attachments: [report], ...over })

export const signerPending = {
  sessionId: 'session-1',
  downloadUpload: () => new Promise<never>(() => {}),
}

export const signerThrows = {
  sessionId: 'session-1',
  downloadUpload: async (): Promise<never> => {
    throw new Error('expired link')
  },
}

type Frame = { captureCharFrame: () => string }

export const pointOf = (frame: Frame, needle: string): { x: number; y: number } | null => {
  const lines = frame.captureCharFrame().split('\n')
  const row = lines.findIndex((line) => line.includes(needle))
  if (row < 0) return null
  const x = (lines[row] ?? '').indexOf(needle)
  return x < 0 ? null : { x, y: row }
}

export const shown = async (entry: ModelSaidEntry): Promise<string> => {
  const setup = await testRender(
    <box flexDirection="column">
      <EntryView entry={entry} width={110} />
    </box>,
    WIDE,
  )
  try {
    await setup.flush()
    return setup.captureCharFrame()
  } finally {
    await teardown(setup)
  }
}

export const entryAt = (entry: ModelSaidEntry): ReactNode => (
  <box flexDirection="column">
    <EntryView entry={entry} width={110} />
  </box>
)

export const linkAt = async (args: {
  entry: ModelSaidEntry
  needle: string
}): Promise<string | null> => {
  const setup = await testRender(entryAt(args.entry), WIDE)
  try {
    await setup.flush()
    await Bun.sleep(5)
    await setup.flush()
    const point = pointOf(setup, args.needle)
    if (point === null) return null
    return setup.renderer.getLinkAt(point.x, point.y)
  } finally {
    await teardown(setup)
  }
}

export const clicked = async (args: {
  entry: ModelSaidEntry
  needle: string
}): Promise<{ opened: string[]; openedFiles: { path: string; line?: number }[] }> => {
  bindPathLinks({ resolve: (mention) => ({ path: mention.path }) })
  const opened: string[] = []
  const openedFiles: { path: string; line?: number }[] = []
  const setup = await testRender(entryAt(args.entry), WIDE)
  installLinkClickOpen({
    renderer: setup.renderer,
    openUrl: (url) => opened.push(url),
    openFile: (file) => openedFiles.push(file),
  })
  try {
    await setup.flush()
    await Bun.sleep(5)
    await setup.flush()
    const point = pointOf(setup, args.needle)
    if (point !== null) await setup.mockMouse.click(point.x, point.y)
    await setup.flush()
    return { opened, openedFiles }
  } finally {
    await teardown(setup)
  }
}

export const mountedModelSaid = async (
  first: ModelSaidEntry,
): Promise<{
  show: (entry: ModelSaidEntry) => Promise<void>
  linkAt: (needle: string) => string | null
  close: () => Promise<void>
}> => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const setup = await createTestRenderer(WIDE)
  const root = createRoot(setup.renderer)
  const show = async (entry: ModelSaidEntry): Promise<void> => {
    await act(async () => {
      root.render(<ModelSaidBlock entry={entry} width={110} />)
      await setup.flush()
    })
    await Bun.sleep(5)
    await setup.flush()
  }
  await show(first)
  return {
    show,
    linkAt: (needle) => {
      const point = pointOf(setup, needle)
      return point === null ? null : setup.renderer.getLinkAt(point.x, point.y)
    },
    close: () => teardown(setup),
  }
}

export const tallyOf = (frame: string, text: string): number => frame.split(text).length - 1

export type ViewerUrl = {
  origin: string
  session: string
  snapshot: string | null
  name: string | null
  source: string | null
}

export const snapshotUrlOf = (url: string | null): ViewerUrl | null => {
  if (url === null) return null
  const parsed = new URL(url)
  return {
    origin: parsed.origin,
    session: /^\/sessions\/([^/]+)$/.exec(parsed.pathname)?.[1] ?? '',
    snapshot: parsed.searchParams.get('snapshot'),
    name: parsed.searchParams.get('name'),
    source: parsed.searchParams.get('source'),
  }
}

export const viewerOf = (args: { uploadId: string; name: string; source?: string }): ViewerUrl => ({
  origin: 'https://byatlas.io',
  session: SESSION,
  snapshot: args.uploadId,
  name: args.name,
  source: args.source ?? null,
})

const markdownFile = (args: {
  id: string
  name: string
  source: string
  pathname: string
}): Attachment => ({
  id: args.id,
  name: args.name,
  mediaType: 'text/markdown',
  size: 8,
  source: args.source,
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: args.id, pathname: args.pathname },
})

export const entityReport = markdownFile({
  id: 'up_entity',
  name: 'a&b.md',
  source: 'file:///tmp/a&b.md',
  pathname: 'a/entity.md',
})

export const escapedReport = markdownFile({
  id: 'up_escaped',
  name: 'a&amp;b.md',
  source: 'file:///tmp/a&amp;b.md',
  pathname: 'a/escaped.md',
})

export const entityReply = (args: { link: string; attachment?: Attachment }): ModelSaidEntry =>
  reply({ text: `the ${args.link}`, attachments: [args.attachment ?? entityReport] })
