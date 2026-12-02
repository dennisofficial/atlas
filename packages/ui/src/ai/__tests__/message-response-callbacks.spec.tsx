import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it } from 'bun:test'
import { act, type ReactNode } from 'react'

import type { MessageResponseProps } from '../message-response'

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

const LocalImage = ({ path, alt }: { path: string; alt: string }) => (
  <img data-slot="local-image" alt={alt} src={`captured:${path}`} />
)

const LocalFile = ({ path, children }: { path: string; children?: ReactNode }) => (
  <a data-slot="local-file" href={`captured:${path}`}>
    {children}
  </a>
)

type MountArgs = {
  markdown: string
  onLinkClick?: MessageResponseProps['onLinkClick']
  localImage?: boolean
  localFile?: boolean
}

async function mount({ markdown, onLinkClick, localImage, localFile }: MountArgs) {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  await act(async () =>
    root.render(
      <MessageResponse
        {...(onLinkClick === undefined ? {} : { onLinkClick })}
        {...(localImage === undefined ? {} : { localImage: LocalImage })}
        {...(localFile === undefined ? {} : { localFile: LocalFile })}
      >
        {markdown}
      </MessageResponse>,
    ),
  )
  return container
}

const click = async (anchor: HTMLAnchorElement) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true })
  await act(async () => {
    anchor.dispatchEvent(event)
  })
  return event
}

const anchorOf = (container: HTMLElement): HTMLAnchorElement | null =>
  container.querySelector<HTMLAnchorElement>('a')

describe('MessageResponse callback coexistence', () => {
  it('leaves a bare local link to onLinkClick when only localImage is supplied', async () => {
    const clicks: string[] = []
    const container = await mount({
      markdown: '![shot](./shot.png) and [audit](../evidence/audit.json)',
      localImage: true,
      onLinkClick: ({ href }) => clicks.push(href),
    })
    const anchor = anchorOf(container)

    expect(anchor?.getAttribute('href')).toBe('../evidence/audit.json')
    expect(container.querySelector('[data-slot="local-image"]')?.getAttribute('src')).toBe(
      'captured:./shot.png',
    )

    if (anchor !== null) await click(anchor)

    expect(clicks).toEqual(['../evidence/audit.json'])
  })

  it('lets a supplied localFile own the captured local link without a second marker', async () => {
    const clicks: string[] = []
    const container = await mount({
      markdown: '[audit](../evidence/audit.json) and [docs](https://example.com/a)',
      localFile: true,
      onLinkClick: ({ href }) => clicks.push(href),
    })
    const captured = container.querySelector('[data-slot="local-file"]')
    const external = container.querySelector('a[href="https://example.com/a"]')

    expect(captured?.getAttribute('href')).toBe('captured:../evidence/audit.json')
    expect(captured?.getAttribute('href')).not.toContain('__atlas')

    if (external !== null) await click(external as HTMLAnchorElement)

    expect(clicks).toEqual(['https://example.com/a'])
  })

  it('does not route an image when only localFile is supplied', async () => {
    const container = await mount({
      markdown: '![shot](./shot.png)',
      localFile: true,
    })

    expect(container.querySelector('[data-slot="local-image"]')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).not.toContain('__atlas')
  })

  it('handles a shared definition per kind when both callbacks are supplied', async () => {
    const container = await mount({
      markdown: '![chart][art]\n\n[chart][art]\n\n[art]: /atlas/home/artifacts/chart.png',
      localImage: true,
      localFile: true,
    })

    expect(container.querySelector('[data-slot="local-image"]')?.getAttribute('src')).toBe(
      'captured:/atlas/home/artifacts/chart.png',
    )
    expect(container.querySelector('[data-slot="local-file"]')?.getAttribute('href')).toBe(
      'captured:/atlas/home/artifacts/chart.png',
    )
  })
})
