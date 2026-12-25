import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { EMessageAuthor, ERowKind, type FoldRow, type ThreadRow } from '../../row-types'
import { attachmentImageKeyOf } from '../../photos/gallery'
import { publishGalleryClose } from '../../photos/gallery-close'
import { type Gallery, galleryOfId, putGallery, subscribeGalleries } from '../../photos/photo-store'

type OpenedGallery = Omit<Gallery, 'uris'> & { uris?: Map<string, string> }

const opened: { id: string; gallery: OpenedGallery }[] = []

mock.module('../../photos/open-photo', () => ({
  openGallery: (gallery: OpenedGallery) => {
    const id = putGallery(gallery)
    opened.push({ id, gallery })
    return id
  },
  openPhoto: () => undefined,
}))

const { useTranscriptGallery } = await import('../transcript-gallery')

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const picture = (id: string): Attachment => ({
  id,
  name: `${id}.png`,
  mediaType: 'image/png',
  size: 1,
  content: { store: EAttachmentStore.Media, hash: id.padEnd(64, '0') },
  image: { width: 10, height: 10 },
})

const imagesRow = (id: string, ids: string[]): ThreadRow => ({
  kind: ERowKind.Message,
  id,
  author: EMessageAuthor.Atlas,
  at: undefined,
  text: '',
  streaming: false,
  steer: false,
  attachments: ids.map(picture),
})

const keysOf = (ids: string[]): string[] => ids.map(attachmentImageKeyOf)

const foldRow = (id: string): FoldRow => ({
  kind: ERowKind.Fold,
  id,
  open: false,
  label: 'Worked for 1s',
  files: null,
})

const rows: ThreadRow[] = [imagesRow('row-a', ['a1', 'a2']), imagesRow('row-b', ['b1'])]

type TView = { rows: readonly ThreadRow[]; visibleRows: readonly ThreadRow[] }

const mount = async (initial: TView) => {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  const centres: { rowId: string }[] = []
  const openedFolds: string[] = []
  let gallery: ReturnType<typeof useTranscriptGallery> | null = null

  const Probe = ({ view }: { view: TView }) => {
    gallery = useTranscriptGallery({
      rows: view.rows,
      visibleRows: view.visibleRows,
      sessionId: 's1',
      threadId: 't1',
      onOpenFold: (foldId) => openedFolds.push(foldId),
      onCentre: (centre) => centres.push(centre),
    })
    return null
  }

  await act(async () => root.render(<Probe view={initial} />))
  return {
    centres,
    openedFolds,
    gallery: () => {
      if (gallery === null) throw new Error('the gallery hook is not rendered')
      return gallery
    },
    render: async (view: TView) => act(async () => root.render(<Probe view={view} />)),
    unmount: async () => act(async () => root.unmount()),
  }
}

const lastOpened = () => {
  const last = opened.at(-1)
  if (last === undefined) throw new Error('no gallery opened')
  return last
}

describe('useTranscriptGallery', () => {
  it('opens the whole thread gallery at the tapped image', async () => {
    const mounted = await mount({ rows, visibleRows: rows })

    expect(
      mounted.gallery().open({ id: attachmentImageKeyOf('a2'), uri: 'https://x/a2.png' }),
    ).toBe(true)

    const { gallery } = lastOpened()
    expect(gallery.photos.map((photo) => photo.id)).toEqual(keysOf(['a1', 'a2', 'b1']))
    expect(gallery.index).toBe(1)
    expect(gallery.sessionId).toBe('s1')
    expect(gallery.uris?.get(attachmentImageKeyOf('a2'))).toBe('https://x/a2.png')
    expect(mounted.gallery().open({ id: 'elsewhere', uri: undefined })).toBe(false)
    await mounted.unmount()
  })

  it('pages through images of a collapsed turn', async () => {
    const hidden = imagesRow('row-hidden', ['h1'])
    const all = [...rows, hidden]
    const mounted = await mount({ rows: all, visibleRows: rows })

    expect(mounted.gallery().open({ id: attachmentImageKeyOf('a1'), uri: undefined })).toBe(true)

    expect(lastOpened().gallery.photos.map((photo) => photo.id)).toEqual(
      keysOf(['a1', 'a2', 'b1', 'h1']),
    )
    await mounted.unmount()
  })

  it('centres the row of the last viewed image when its own viewer closes', async () => {
    const mounted = await mount({ rows, visibleRows: rows })
    mounted.gallery().open({ id: attachmentImageKeyOf('a1'), uri: undefined })
    const owner = lastOpened().gallery.owner ?? ''

    publishGalleryClose({ owner: 'another-transcript', photoId: attachmentImageKeyOf('b1') })
    publishGalleryClose({ owner, photoId: attachmentImageKeyOf('b1') })
    publishGalleryClose({ owner, photoId: attachmentImageKeyOf('a2') })

    expect(mounted.centres).toEqual([{ rowId: 'row-b' }, { rowId: 'row-a' }])
    await mounted.unmount()
  })

  it('opens the fold that hides the last viewed image, then centres its row', async () => {
    const all = [...rows, imagesRow('row-c', ['c1']), imagesRow('answer', [])]
    const folded = [...rows, foldRow('fold:answer'), all[3] as ThreadRow]
    const mounted = await mount({ rows: all, visibleRows: folded })
    mounted.gallery().open({ id: attachmentImageKeyOf('c1'), uri: undefined })
    const owner = lastOpened().gallery.owner ?? ''

    await act(async () => publishGalleryClose({ owner, photoId: attachmentImageKeyOf('c1') }))

    expect(mounted.openedFolds).toEqual(['fold:answer'])
    expect(mounted.centres).toEqual([])

    await mounted.render({
      rows: all,
      visibleRows: [...rows, foldRow('fold:answer'), ...all.slice(2)],
    })

    expect(mounted.centres).toEqual([{ rowId: 'row-c' }])
    await mounted.unmount()
  })

  it('publishes images that arrive while its viewer is open', async () => {
    const mounted = await mount({ rows, visibleRows: rows })
    mounted.gallery().open({ id: attachmentImageKeyOf('b1'), uri: undefined })
    const { id } = lastOpened()
    const heard: string[][] = []
    const unsubscribe = subscribeGalleries(() =>
      heard.push(galleryOfId(id)?.photos.map((photo) => photo.id) ?? []),
    )

    const grown = [...rows, imagesRow('row-new', ['n1', 'n2'])]
    await mounted.render({ rows: grown, visibleRows: grown })
    unsubscribe()

    expect(heard).toEqual([keysOf(['a1', 'a2', 'b1', 'n1', 'n2'])])
    expect(galleryOfId(id)?.index).toBe(2)

    publishGalleryClose({
      owner: lastOpened().gallery.owner ?? '',
      photoId: attachmentImageKeyOf('n2'),
    })
    const after = [...grown, imagesRow('row-later', ['l1'])]
    await mounted.render({ rows: after, visibleRows: after })
    expect(galleryOfId(id)?.photos).toHaveLength(5)
    await mounted.unmount()
  })
})
