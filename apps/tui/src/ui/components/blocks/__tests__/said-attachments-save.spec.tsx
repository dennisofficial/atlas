import { afterEach, describe, expect, test } from 'bun:test'
import { testRender } from '@opentui/react/test-utils'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { applyAttachmentDownloadSession } from '../../../attachment-download-store'
import { dismissNotice } from '../../../notice-store'
import type { SaveEnvironment } from '../../../save-attachment'
import { glyph } from '../../../theme'
import {
  capturedVideo,
  downloadedIn,
  environmentOf,
  inlineNote,
  removeTemporaryHomes,
  temporaryHome,
} from '../../../__tests__/save-attachment-fixture'
import { SaidAttachments } from '../said-attachments'

afterEach(() => {
  applyAttachmentDownloadSession(undefined)
  dismissNotice()
  removeTemporaryHomes()
})

const mounted = async (args: {
  attachments: readonly Attachment[]
  width: number
  environment?: SaveEnvironment
  opened?: string[]
}) => {
  const setup = await testRender(
    <SaidAttachments
      attachments={args.attachments}
      {...(args.environment === undefined ? {} : { saveEnvironment: args.environment })}
      onOpenUrl={(url) => args.opened?.push(url)}
    />,
    { width: args.width, height: 12 },
  )
  await setup.renderOnce()
  const rows = (): string[] => setup.captureCharFrame().split('\n')
  return { ...setup, rows }
}

const settle = async (flush: () => Promise<void>): Promise<void> => {
  await flush()
  await Bun.sleep(20)
  await flush()
}

describe('the save control beside an attachment chip', () => {
  test('a click saves the file and opens nothing', async () => {
    const home = temporaryHome({ downloads: true })
    const opened: string[] = []
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: true, downloadUrl: 'https://blob/demo.mp4' }),
    })
    const view = await mounted({
      attachments: [capturedVideo],
      width: 60,
      environment: environmentOf({ home }),
      opened,
    })
    const rows = view.rows()
    const row = rows.findIndex((line) => line.includes(glyph.download))
    await view.mockMouse.click(rows[row]?.indexOf(glyph.download) ?? 0, row)
    await settle(view.flush)

    expect(downloadedIn(home)).toEqual(['demo.mp4'])
    expect(opened).toEqual([])
    view.renderer.destroy()
  })

  test('shows it is busy while the download runs', async () => {
    const home = temporaryHome({ downloads: true })
    const release = Promise.withResolvers<Response>()
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: true, downloadUrl: 'https://blob/demo.mp4' }),
    })
    const view = await mounted({
      attachments: [capturedVideo],
      width: 60,
      environment: environmentOf({ home, fetch: () => release.promise }),
    })
    const rows = view.rows()
    const row = rows.findIndex((line) => line.includes(glyph.download))
    await view.mockMouse.click(rows[row]?.indexOf(glyph.download) ?? 0, row)
    await settle(view.flush)
    expect(view.rows()[row]).toContain(glyph.busy)

    release.resolve(new Response('bytes'))
    await settle(view.flush)
    expect(view.rows()[row]).toContain(glyph.download)
    view.renderer.destroy()
  })

  test('is absent when there is nothing to save', async () => {
    const empty: Attachment = {
      id: 'media:empty',
      name: 'gone.png',
      mediaType: 'image/png',
      size: 0,
      content: { store: EAttachmentStore.Media, hash: '' },
    }
    const view = await mounted({ attachments: [empty], width: 60 })
    expect(view.rows().join('\n')).toContain('gone.png')
    expect(view.rows().join('\n')).not.toContain(glyph.download)
    view.renderer.destroy()
  })

  test('stays beside its chip when the row wraps', async () => {
    const view = await mounted({ attachments: [inlineNote, capturedVideo], width: 24 })
    const rows = view.rows().filter((line) => line.trim() !== '')
    expect(rows.map((line) => line.trim())).toEqual([
      `${glyph.file} note.txt  ${glyph.download}`,
      `${glyph.file} demo.mp4  ${glyph.download}`,
    ])
    view.renderer.destroy()
  })

  test('stays on screen when a name is wider than the terminal', async () => {
    const long: Attachment = { ...inlineNote, name: `${'quarterly-'.repeat(5)}report.txt` }
    const view = await mounted({ attachments: [long], width: 24 })
    const rows = view.rows()
    expect(rows[0]).toContain(glyph.download)
    expect(rows.join('\n').replace(/[\s\u2193]/g, '')).toContain(long.name)
    view.renderer.destroy()
  })
})
