import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it, mock } from 'bun:test'
import { act, useState } from 'react'

GlobalRegistrator.register()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const { ImageCarouselDialog } = await import('../image-carousel')
const { MessageImageThumb, MessageImageOpenProvider } = await import('../message-images')
type CarouselImage = import('../image-carousel').CarouselImage

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

let unmount: (() => void) | null = null

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = null
  document.body.innerHTML = ''
})

const THREE: readonly CarouselImage[] = [
  { id: 'a', alt: 'a.png', src: 'https://img.test/a.png' },
  { id: 'b', alt: 'b.png', src: 'https://img.test/b.png' },
  { id: 'c', alt: 'c.png' },
]

function Harness(props: { images: readonly CarouselImage[]; start: number }) {
  const [index, setIndex] = useState(props.start)
  const [open, setOpen] = useState(true)
  return (
    <ImageCarouselDialog
      images={props.images}
      index={index}
      open={open}
      onIndexChange={setIndex}
      onOpenChange={setOpen}
    />
  )
}

async function render(node: React.ReactNode) {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  await act(async () => root.render(node))
  return container
}

const counter = () => document.querySelector('[data-carousel-counter]')?.textContent ?? null
const title = () => document.querySelector('[data-carousel-title]')?.textContent ?? null
const shownPath = () => document.querySelector('[data-carousel-path]')?.textContent ?? null
const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)
const shownSrc = () => document.querySelector('[data-image-zoom-stage] img')?.getAttribute('src')
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')

const pointer = (args: { type: string; x: number }) =>
  new PointerEvent(args.type, {
    bubbles: true,
    pointerId: 1,
    pointerType: 'touch',
    clientX: args.x,
    clientY: 100,
  })

describe('ImageCarouselDialog', () => {
  it('pages with the buttons and hides them at the ends', async () => {
    await render(<Harness images={THREE} start={0} />)
    expect(counter()).toBe('1 / 3')
    expect(button('Previous image')).toBeNull()
    expect(shownSrc()).toBe('https://img.test/a.png')

    await act(async () => button('Next image')?.click())
    expect(counter()).toBe('2 / 3')
    expect(shownSrc()).toBe('https://img.test/b.png')

    await act(async () => button('Next image')?.click())
    expect(counter()).toBe('3 / 3')
    expect(button('Next image')).toBeNull()
    expect(document.querySelector('[role="status"]')).not.toBeNull()
  })

  it('pages with the arrow keys', async () => {
    await render(<Harness images={THREE} start={1} />)
    await act(async () => {
      dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    expect(counter()).toBe('1 / 3')
    await act(async () => {
      dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    expect(counter()).toBe('1 / 3')
  })

  it('pages on a horizontal touch swipe', async () => {
    await render(<Harness images={THREE} start={0} />)
    const stage = document.querySelector('[data-carousel-stage]')
    await act(async () => {
      stage?.dispatchEvent(pointer({ type: 'pointerdown', x: 300 }))
      stage?.dispatchEvent(pointer({ type: 'pointerup', x: 200 }))
    })
    expect(counter()).toBe('2 / 3')
  })

  it('downloads the shown image, once at a time, when the host can', async () => {
    const handleDownload = mock(() => undefined)
    const carousel = (downloading: boolean) => (
      <ImageCarouselDialog
        images={THREE}
        index={0}
        open
        onIndexChange={() => undefined}
        onOpenChange={() => undefined}
        onDownload={handleDownload}
        downloading={downloading}
      />
    )
    await render(carousel(false))
    await act(async () => button('Download image')?.click())
    expect(handleDownload).toHaveBeenCalledTimes(1)
    await act(async () => unmount?.())
    await render(carousel(true))
    expect(button('Download image')?.disabled).toBe(true)
  })

  it('offers no download when the host cannot', async () => {
    await render(<Harness images={THREE} start={0} />)
    expect(button('Download image')).toBeNull()
  })

  it('shows no counter and no arrows for one image', async () => {
    await render(<Harness images={THREE.slice(0, 1)} start={0} />)
    expect(counter()).toBeNull()
    expect(button('Previous image')).toBeNull()
    expect(button('Next image')).toBeNull()
  })

  it('names each image and shows its path as it pages', async () => {
    const variants: readonly CarouselImage[] = [
      { id: 'a', alt: 'Variant A', path: '/work/mocks/a.png', src: 'https://img.test/a.png' },
      { id: 'b', alt: 'b.png', path: 'b.png', src: 'https://img.test/b.png' },
    ]
    await render(<Harness images={variants} start={0} />)
    expect(title()).toBe('Variant A')
    expect(shownPath()).toBe('/work/mocks/a.png')

    await act(async () => button('Next image')?.click())
    expect(title()).toBe('b.png')
    expect(shownPath()).toBeNull()
  })
})

describe('MessageImageThumb with an opener', () => {
  const image = { id: 'shot', src: 'https://img.test/shot.png', alt: 'shot.png' }

  it('calls onOpen instead of opening its own dialog', async () => {
    const handleOpen = mock((_image: typeof image) => undefined)
    const container = await render(<MessageImageThumb image={image} onOpen={handleOpen} />)
    const trigger = container.querySelector<HTMLButtonElement>('[data-gallery-image="shot"]')
    await act(async () => trigger?.click())
    expect(handleOpen).toHaveBeenCalledWith(image)
    expect(dialog()).toBeNull()
  })

  it('takes the opener from the provider', async () => {
    const handleOpen = mock((_image: typeof image) => undefined)
    const container = await render(
      <MessageImageOpenProvider value={handleOpen}>
        <MessageImageThumb image={image} />
      </MessageImageOpenProvider>,
    )
    await act(async () => container.querySelector<HTMLButtonElement>('button')?.click())
    expect(handleOpen).toHaveBeenCalledTimes(1)
    expect(dialog()).toBeNull()
  })
})
