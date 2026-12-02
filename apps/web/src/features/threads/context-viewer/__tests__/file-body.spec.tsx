import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactNode } from 'react'

import { EContextFileKind } from '@dltech/atlas-core'

import type { LoadedWorkspaceFile } from '../../data/use-workspace-file'
import { ERenderKind } from '../context-model'
import { FileBody } from '../file-viewer'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

const renderInto = async (node: ReactNode) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(node))
  return { host, unmount: () => act(async () => root.unmount()) }
}

const loadedText = (content: string) =>
  ({ state: 'ready', file: { type: 'text', content, truncated: false } }) as const

const clickLink = async ({ host, text }: { host: HTMLElement; text: string }): Promise<boolean> => {
  const link = [...host.querySelectorAll('a')].find((anchor) => anchor.textContent === text)
  if (link === undefined) throw new Error(`no link named ${text}`)
  let prevented = true
  await act(async () => {
    prevented = !link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  return prevented
}

describe('FileBody', () => {
  it('renders markdown as formatted content when asked to', async () => {
    const { host, unmount } = await renderInto(
      <FileBody
        path="docs/README.md"
        loaded={loadedText('# Title\n\nSome **bold** text')}
        marks={[]}
        rendered={ERenderKind.Markdown}
      />,
    )
    expect(host.querySelector('h1')?.textContent).toBe('Title')
    expect(host.textContent).toContain('Some bold text')
    expect(host.textContent).not.toContain('**')
    await unmount()
  })

  it('renders html in a sandboxed frame without same-origin access', async () => {
    const { host, unmount } = await renderInto(
      <FileBody
        path="site/index.html"
        loaded={loadedText('<h1>Hello</h1>')}
        marks={[]}
        rendered={ERenderKind.Html}
      />,
    )
    const frame = host.querySelector('iframe')
    expect(frame?.getAttribute('srcdoc')).toBe('<h1>Hello</h1>')
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts')
    await unmount()
  })

  it('opens a relative file link through the callback and keeps the page', async () => {
    const opened: string[] = []
    const { host, unmount } = await renderInto(
      <FileBody
        path="artifacts/cpu-benchmark.md"
        loaded={loadedText('Read the [audit](../evidence/audit.json).')}
        marks={[]}
        rendered={ERenderKind.Markdown}
        onFileLink={(path) => opened.push(path)}
      />,
    )

    expect(await clickLink({ host, text: 'audit' })).toBe(true)
    expect(opened).toEqual(['evidence/audit.json'])
    await unmount()
  })

  it('leaves an external link and a fragment to the page', async () => {
    const opened: string[] = []
    const { host, unmount } = await renderInto(
      <FileBody
        path="report.md"
        loaded={loadedText('[site](https://example.com) and [top](#summary)')}
        marks={[]}
        rendered={ERenderKind.Markdown}
        onFileLink={(path) => opened.push(path)}
      />,
    )

    expect(await clickLink({ host, text: 'site' })).toBe(false)
    expect(await clickLink({ host, text: 'top' })).toBe(false)
    expect(opened).toEqual([])
    await unmount()
  })

  it('opens a bare relative link from the file directory', async () => {
    const opened: string[] = []
    const { host, unmount } = await renderInto(
      <FileBody
        path="artifacts/cpu-benchmark.md"
        loaded={loadedText('[audit](audit.json)')}
        marks={[]}
        rendered={ERenderKind.Markdown}
        onFileLink={(path) => opened.push(path)}
      />,
    )

    expect(await clickLink({ host, text: 'audit' })).toBe(true)
    expect(opened).toEqual(['artifacts/audit.json'])
    await unmount()
  })

  it('stops a link that walks past the scope root', async () => {
    const opened: string[] = []
    const { host, unmount } = await renderInto(
      <FileBody
        path="docs/guide.md"
        loaded={loadedText('[secret](../../secret.md)')}
        marks={[]}
        rendered={ERenderKind.Markdown}
        onFileLink={(path) => opened.push(path)}
      />,
    )

    expect(await clickLink({ host, text: 'secret' })).toBe(true)
    expect(opened).toEqual([])
    await unmount()
  })

  it('stops a local link with no file target', async () => {
    const opened: string[] = []
    const { host, unmount } = await renderInto(
      <FileBody
        path="docs/guide.md"
        loaded={loadedText('[folder](/docs/) and [root](/)')}
        marks={[]}
        rendered={ERenderKind.Markdown}
        onFileLink={(path) => opened.push(path)}
      />,
    )

    expect(await clickLink({ host, text: 'folder' })).toBe(true)
    expect(await clickLink({ host, text: 'root' })).toBe(true)
    expect(opened).toEqual(['docs'])
    await unmount()
  })

  it('keeps the default link behavior when no file callback is given', async () => {
    const { host, unmount } = await renderInto(
      <FileBody
        path="docs/guide.md"
        loaded={loadedText('[notes](./notes.md)')}
        marks={[]}
        rendered={ERenderKind.Markdown}
      />,
    )

    expect(await clickLink({ host, text: 'notes' })).toBe(false)
    await unmount()
  })

  it('renders a media file from its base64 as an object URL', async () => {
    const loaded: LoadedWorkspaceFile = {
      state: 'ready',
      file: {
        type: 'media',
        path: 'media/shot.png',
        kind: EContextFileKind.Image,
        mime: 'image/png',
        base64: btoa('png'),
        bytes: 3,
      },
    }
    const { host, unmount } = await renderInto(
      <FileBody path="media/shot.png" loaded={loaded} marks={[]} rendered={null} />,
    )

    const image = host.querySelector('img')
    if (!(image instanceof HTMLImageElement)) throw new Error('image missing')
    const objectUrl = image.getAttribute('src') ?? ''
    expect(objectUrl).toStartWith('blob:')
    expect(image.getAttribute('alt')).toBe('media/shot.png')
    const revoked: string[] = []
    const revoke = URL.revokeObjectURL
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url)
      revoke(url)
    }
    await unmount()
    URL.revokeObjectURL = revoke
    expect(revoked).toEqual([objectUrl])
  })
})
