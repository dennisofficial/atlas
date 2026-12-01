import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

GlobalRegistrator.register()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const { MessageResponse } = await import('../message-response')

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

let unmount: (() => void) | null = null

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = null
  document.body.innerHTML = ''
})

type Click = { href: string }

async function mount({
  markdown,
  withCallback = true,
}: {
  markdown: string
  withCallback?: boolean
}) {
  const { createRoot } = await import('react-dom/client')
  const clicks: Click[] = []
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  await act(async () =>
    root.render(
      <MessageResponse
        onLinkClick={
          withCallback
            ? ({ href, event }) => {
                clicks.push({ href })
                event.preventDefault()
              }
            : undefined
        }
      >
        {markdown}
      </MessageResponse>,
    ),
  )
  return { container, clicks }
}

const anchorOf = (container: HTMLElement): HTMLAnchorElement | null =>
  container.querySelector<HTMLAnchorElement>('a')

const click = async (anchor: HTMLAnchorElement) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true })
  await act(async () => {
    anchor.dispatchEvent(event)
  })
  return event
}

const LOCAL_PATHS = [
  'audit.json',
  'nested/a.md',
  '../evidence/audit.json',
  '../../escape.json',
  '/atlas/home/context/artifacts/shot.png',
  '$ATLAS_CONTEXT_DIR/artifacts/shot.png',
]

describe('MessageResponse local links', () => {
  it('hands the authored local path to onLinkClick', async () => {
    for (const path of LOCAL_PATHS) {
      const { container, clicks } = await mount({ markdown: `[file](<${path}>)` })
      const anchor = anchorOf(container)

      expect(anchor?.getAttribute('href')).toBe(path)
      expect(clicks.map(({ href }) => href)).toEqual([])

      if (anchor !== null) await click(anchor)

      expect(clicks.map(({ href }) => href)).toEqual([path])
    }
  })

  it('keeps a reference-style local link', async () => {
    const { container, clicks } = await mount({
      markdown: '[audit][evidence]\n\n[evidence]: ../evidence/audit.json',
    })
    const anchor = anchorOf(container)

    expect(anchor?.getAttribute('href')).toBe('../evidence/audit.json')

    if (anchor !== null) await click(anchor)

    expect(clicks.map(({ href }) => href)).toEqual(['../evidence/audit.json'])
  })

  it('lets the callback prevent the default navigation', async () => {
    const { container } = await mount({ markdown: '[file](../evidence/audit.json)' })
    const anchor = anchorOf(container)
    if (anchor === null) throw new Error('no anchor rendered')

    const event = await click(anchor)

    expect(event.defaultPrevented).toBe(true)
  })

  it('leaves web, mail and in-page hrefs alone', async () => {
    for (const [markdown, href] of [
      ['[web](https://example.com/a)', 'https://example.com/a'],
      ['[mail](mailto:someone@example.com)', 'mailto:someone@example.com'],
      ['[section](#heading)', '#heading'],
    ] as const) {
      const { container, clicks } = await mount({ markdown })
      const anchor = anchorOf(container)

      expect(anchor?.getAttribute('href')).toBe(href)

      if (anchor !== null) await click(anchor)

      expect(clicks.map((clicked) => clicked.href)).toEqual([href])
    }
  })

  it('keeps the existing behavior without onLinkClick', async () => {
    const { container, clicks } = await mount({
      markdown: '[web](https://example.com/a)',
      withCallback: false,
    })
    const anchor = anchorOf(container)

    expect(anchor?.getAttribute('href')).toBe('https://example.com/a')
    expect(anchor?.getAttribute('target')).toBe('_blank')
    expect(clicks).toEqual([])
  })

  it('still blocks a bare local name without onLinkClick', async () => {
    const { container } = await mount({ markdown: '[audit](audit.json)', withCallback: false })

    expect(anchorOf(container)).toBeNull()
    expect(container.textContent).toContain('[blocked]')
  })
})
