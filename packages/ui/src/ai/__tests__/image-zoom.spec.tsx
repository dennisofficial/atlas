import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

GlobalRegistrator.register()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const { ImageZoom } = await import('../image-zoom')

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

let unmount: (() => void) | null = null

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = null
  document.body.innerHTML = ''
})

async function mount(src = 'https://signed.test/shot.png') {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  await act(async () => root.render(<ImageZoom src={src} alt="shot.png" />))
  return {
    container,
    rerender: (next: string) =>
      act(async () => root.render(<ImageZoom src={next} alt="shot.png" />)),
  }
}

const press = (container: HTMLElement, label: string) =>
  act(async () => {
    container
      .querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

const levelOf = (container: HTMLElement) =>
  container.querySelector('[data-zoom-level]')?.textContent

describe('ImageZoom', () => {
  it('centres the image at fit with zoom out and fit disabled', async () => {
    const { container } = await mount()
    const stage = container.querySelector('[data-image-zoom-stage]')
    expect(stage?.className).toContain('items-center')
    expect(stage?.className).toContain('justify-center')
    expect(levelOf(container)).toBe('100%')
    expect(container.querySelector('[aria-label="Zoom out"]')?.hasAttribute('disabled')).toBe(true)
    expect(container.querySelector('[aria-label="Fit to view"]')?.hasAttribute('disabled')).toBe(
      true,
    )
  })

  it('zooms in and back to fit from the toolbar', async () => {
    const { container } = await mount()

    await press(container, 'Zoom in')
    expect(levelOf(container)).toBe('150%')
    expect(container.querySelector('img')?.getAttribute('style')).toContain('scale(1.5)')

    await press(container, 'Fit to view')
    expect(levelOf(container)).toBe('100%')
  })

  it('zooms with the wheel and toggles on double-click', async () => {
    const { container } = await mount()
    const stage = container.querySelector('[data-image-zoom-stage]')

    await act(async () => {
      stage?.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -200, bubbles: true, cancelable: true }),
      )
    })
    expect(levelOf(container)).toBe('149%')

    await act(async () => {
      stage?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(levelOf(container)).toBe('100%')

    await act(async () => {
      stage?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(levelOf(container)).toBe('250%')
  })

  it('returns to fit when the image changes', async () => {
    const { container, rerender } = await mount()
    await press(container, 'Zoom in')

    await rerender('https://signed.test/other.png')

    expect(levelOf(container)).toBe('100%')
  })
})
