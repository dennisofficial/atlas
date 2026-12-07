import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, describe, expect, it } from 'bun:test'

GlobalRegistrator.register()
const { centerDeltaOf, centerWhenMounted, CENTER_RETRY_FRAMES } = await import(
  '../chat-internals/center-when-mounted'
)

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const boxed = (args: { top: number; height: number }): HTMLElement => {
  const element = document.createElement('button')
  element.getBoundingClientRect = () => new DOMRect(0, args.top, 100, args.height)
  document.body.append(element)
  return element
}

describe('centerWhenMounted', () => {
  it('scrolls the target to the middle of the viewport', () => {
    expect(
      centerDeltaOf({ target: { top: 900, height: 100 }, viewport: { top: 0, height: 600 } }),
    ).toBe(650)
  })

  it('scrolls by the offset and focuses the target once it is mounted', () => {
    const target = boxed({ top: 100, height: 50 })
    const viewport = boxed({ top: 0, height: 600 })
    const scrolled: number[] = []
    let revealed = 0
    centerWhenMounted({
      find: () => ({ target, viewport }),
      reveal: () => {
        revealed += 1
      },
      scrollBy: (delta) => scrolled.push(delta),
    })
    expect(scrolled).toEqual([-175])
    expect(revealed).toBe(0)
    expect(document.activeElement).toBe(target)
  })

  it('reveals the item, then retries for a bounded number of frames', async () => {
    let finds = 0
    let revealed = 0
    centerWhenMounted({
      find: () => {
        finds += 1
        return null
      },
      reveal: () => {
        revealed += 1
      },
      scrollBy: () => undefined,
    })
    for (let frame = 0; frame < CENTER_RETRY_FRAMES + 2; frame += 1)
      await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(revealed).toBe(1)
    expect(finds).toBe(CENTER_RETRY_FRAMES)
  })
})
