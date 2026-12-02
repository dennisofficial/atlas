import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { useTranscriptTail } from '../components/use-transcript-tail'

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

type TailArgs = Parameters<typeof useTranscriptTail>[0]
type ScrollArgs = Parameters<NonNullable<TailArgs['listRef']['current']>['scrollToOffset']>[0]

const scrollEvent = ({
  offset,
  content,
  viewport,
}: {
  offset: number
  content: number
  viewport: number
}) => ({
  nativeEvent: {
    contentOffset: { y: offset },
    contentSize: { height: content },
    layoutMeasurement: { height: viewport },
  },
})

const layoutEvent = (height: number) => ({ nativeEvent: { layout: { height } } })

const NOOP = () => undefined

const mountTail = async (overrides: Partial<TailArgs> = {}) => {
  const { createRoot } = await import('react-dom/client')
  const scrolls: ScrollArgs[] = []
  const listRef: TailArgs['listRef'] = {
    current: {
      scrollToOffset: (args) => {
        scrolls.push(args)
      },
    },
  }
  const props: TailArgs = {
    listRef,
    threadId: 'thread-a',
    nativeBottom: 0,
    keyboardVisible: false,
    awaitingFirstReveal: true,
    hasEarlier: false,
    showEarlier: NOOP,
    reveal: NOOP,
    revealPrepended: NOOP,
    firstRowId: 'row-1',
    onLoadOlder: undefined,
    ...overrides,
  }
  let tail: ReturnType<typeof useTranscriptTail> | null = null

  const Probe = () => {
    tail = useTranscriptTail(props)
    return null
  }

  const root = createRoot(document.createElement('div'))
  const commit = async () => {
    await act(async () => {
      root.render(<Probe />)
    })
  }
  const hook = () => {
    if (tail === null) throw new Error('tail hook is not rendered')
    return tail
  }
  const run = async (handler: () => void) => {
    await act(async () => {
      handler()
    })
  }

  await commit()

  return {
    scrolls,
    hook,
    run,
    update: async (patch: Partial<TailArgs>) => {
      Object.assign(props, patch)
      await commit()
    },
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })
    },
  }
}

type MountedTail = Awaited<ReturnType<typeof mountTail>>

const measure = async ({
  mounted,
  content,
  viewport,
}: {
  mounted: MountedTail
  content: number
  viewport: number
}) => {
  await mounted.run(() => mounted.hook().handleLayout(layoutEvent(viewport)))
  await mounted.run(() => mounted.hook().handleContentSizeChange(0, content))
}

const detach = async ({
  mounted,
  offset,
  content,
  viewport,
}: {
  mounted: MountedTail
  offset: number
  content: number
  viewport: number
}) => {
  await mounted.run(() =>
    mounted.hook().handleScrollBeginDrag(scrollEvent({ offset, content, viewport })),
  )
  await mounted.run(() => mounted.hook().handleScroll(scrollEvent({ offset, content, viewport })))
  await mounted.run(() =>
    mounted.hook().handleScrollEndDrag(scrollEvent({ offset, content, viewport })),
  )
}

describe('useTranscriptTail across a thread change', () => {
  it('pins new content with the viewport the list already measured', async () => {
    const mounted = await mountTail({ threadId: 'thread-a' })
    await measure({ mounted, content: 2000, viewport: 800 })
    await mounted.update({ threadId: 'thread-b' })
    await mounted.run(() => mounted.hook().handleContentSizeChange(0, 3000))

    expect(mounted.scrolls.at(-1)).toEqual({ offset: 2200, animated: false })
    expect(mounted.hook().scrollToEndVisible).toBe(false)
    await mounted.unmount()
  })

  it('pins past the native inset with the viewport the list already measured', async () => {
    const mounted = await mountTail({ nativeBottom: 34 })
    await measure({ mounted, content: 2000, viewport: 800 })
    await mounted.update({ threadId: 'thread-b' })
    await mounted.run(() => mounted.hook().handleContentSizeChange(0, 3000))

    expect(mounted.scrolls.at(-1)).toEqual({ offset: 2234, animated: false })
    await mounted.unmount()
  })
})

describe('useTranscriptTail scroll to end visibility', () => {
  it('hides while the transcript has no rows even when the padding scrolls', async () => {
    const mounted = await mountTail({ awaitingFirstReveal: false })
    await measure({ mounted, content: 700, viewport: 400 })
    await detach({ mounted, offset: 0, content: 700, viewport: 400 })

    expect(mounted.hook().scrollToEndVisible).toBe(false)
    await mounted.unmount()
  })

  it('hides a short measured transcript with no rows', async () => {
    const mounted = await mountTail({ awaitingFirstReveal: false })
    await measure({ mounted, content: 500, viewport: 800 })
    await detach({ mounted, offset: 0, content: 500, viewport: 800 })

    expect(mounted.hook().scrollToEndVisible).toBe(false)
    await mounted.unmount()
  })

  it('hides as soon as the transcript empties, without a new scroll event', async () => {
    const mounted = await mountTail()
    await measure({ mounted, content: 2000, viewport: 800 })
    await detach({ mounted, offset: 700, content: 2000, viewport: 800 })
    expect(mounted.hook().scrollToEndVisible).toBe(true)

    await mounted.update({ awaitingFirstReveal: false })

    expect(mounted.hook().scrollToEndVisible).toBe(false)
    await mounted.unmount()
  })
})

describe('useTranscriptTail while the reader is away from the tail', () => {
  it('leaves the scroll position alone when content grows and the keyboard opens', async () => {
    const mounted = await mountTail()
    await measure({ mounted, content: 2000, viewport: 800 })
    await detach({ mounted, offset: 700, content: 2000, viewport: 800 })
    const before = mounted.scrolls.length

    await mounted.run(() => mounted.hook().handleContentSizeChange(0, 3000))
    await mounted.update({ keyboardVisible: true })
    await mounted.update({ nativeBottom: 34 })

    expect(mounted.scrolls).toHaveLength(before)
    expect(mounted.hook().scrollToEndVisible).toBe(true)
    await mounted.unmount()
  })
})

describe('useTranscriptTail jump to the tail', () => {
  it('jumps to the exact bottom and hides the button', async () => {
    const mounted = await mountTail()
    await measure({ mounted, content: 2000, viewport: 800 })
    await detach({ mounted, offset: 700, content: 2000, viewport: 800 })

    await mounted.run(() => mounted.hook().handleJumpToTail())

    expect(mounted.scrolls.at(-1)).toEqual({ offset: 1200, animated: false })
    expect(mounted.hook().scrollToEndVisible).toBe(false)
    await mounted.unmount()
  })

  it('cannot be detached again by the end of the glide it replaced', async () => {
    const mounted = await mountTail()
    await measure({ mounted, content: 2000, viewport: 800 })
    await detach({ mounted, offset: 700, content: 2000, viewport: 800 })
    await mounted.run(() =>
      mounted
        .hook()
        .handleMomentumScrollBegin(scrollEvent({ offset: 700, content: 2000, viewport: 800 })),
    )
    await mounted.run(() => mounted.hook().handleJumpToTail())

    await mounted.run(() =>
      mounted
        .hook()
        .handleMomentumScrollEnd(scrollEvent({ offset: 700, content: 2000, viewport: 800 })),
    )

    expect(mounted.hook().scrollToEndVisible).toBe(false)
    await mounted.unmount()
  })

  it('follows content that grows after the jump', async () => {
    const mounted = await mountTail()
    await measure({ mounted, content: 2000, viewport: 800 })
    await detach({ mounted, offset: 700, content: 2000, viewport: 800 })
    await mounted.run(() => mounted.hook().handleJumpToTail())

    await mounted.run(() => mounted.hook().handleContentSizeChange(0, 3000))

    expect(mounted.scrolls.at(-1)).toEqual({ offset: 2200, animated: false })
    expect(mounted.hook().scrollToEndVisible).toBe(false)
    await mounted.unmount()
  })

  it('waits for a missing measurement before it scrolls, then scrolls once', async () => {
    const mounted = await mountTail()
    await mounted.run(() => mounted.hook().handleJumpToTail())
    expect(mounted.scrolls).toHaveLength(0)

    await mounted.run(() => mounted.hook().handleLayout(layoutEvent(800)))
    await mounted.run(() => mounted.hook().handleContentSizeChange(0, 2000))

    expect(mounted.scrolls).toEqual([{ offset: 1200, animated: false }])
    await mounted.unmount()
  })
})
