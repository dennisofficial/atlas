import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native'

import type { RailPromptMark } from '@dltech/atlas-client/stream'

import { useTranscriptRail } from '../components/use-transcript-rail'
import { railRowMarksOf } from '../components/transcript-rail-model'
import { EMessageAuthor, ERowKind, type MessageRow, type ThreadRow } from '../row-types'

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const messageOf = (id: string): MessageRow => ({
  kind: ERowKind.Message,
  id,
  author: EMessageAuthor.You,
  at: undefined,
  text: id,
  streaming: false,
  steer: false,
  attachments: [],
})

const rowsOf = (ids: readonly string[]): ThreadRow[] => ids.map(messageOf)

const ALL_ROWS = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5']

type RailArgs = Parameters<typeof useTranscriptRail>[0]
type ScrollArgs = Parameters<NonNullable<RailArgs['listRef']['current']>['scrollToIndex']>[0]
type OffsetArgs = Parameters<NonNullable<RailArgs['listRef']['current']>['scrollToOffset']>[0]

type TFailHandler = (failure: { index: number; averageItemLength: number }) => void

const NOOP = () => undefined

const mountRail = async (
  overrides: Partial<RailArgs> = {},
  jumps: { failFromIndex?: number; alwaysFail?: boolean } = {},
) => {
  const { createRoot } = await import('react-dom/client')
  const scrolls: ScrollArgs[] = []
  const offsets: OffsetArgs[] = []
  const detaches: boolean[] = []
  const reveals: string[] = []
  const failed: { handler: TFailHandler | null } = { handler: null }
  const listRef: RailArgs['listRef'] = {
    current: {
      scrollToIndex: (args) => {
        scrolls.push(args)
        const unmeasured =
          jumps.failFromIndex !== undefined &&
          args.index >= jumps.failFromIndex &&
          offsets.length === 0
        if (jumps.alwaysFail === true || unmeasured)
          failed.handler?.({ index: args.index, averageItemLength: 40 })
      },
      scrollToOffset: (args) => {
        offsets.push(args)
      },
    },
  }
  const allRows = rowsOf(ALL_ROWS)
  const props: RailArgs = {
    scrollRows: allRows,
    allRows,
    marks: railRowMarksOf(allRows),
    listRef,
    topInset: 0,
    bottomInset: 0,
    detachTail: () => {
      detaches.push(true)
    },
    revealRow: (rowId) => {
      reveals.push(rowId)
    },
    onScroll: NOOP,
    onScrollBeginDrag: NOOP,
    onMomentumScrollBegin: NOOP,
    ...overrides,
  }
  let rail: ReturnType<typeof useTranscriptRail> | null = null

  const Probe = () => {
    rail = useTranscriptRail(props)
    failed.handler = rail.handleScrollToIndexFailed
    return null
  }

  const root = createRoot(document.createElement('div'))
  const commit = async () => {
    await act(async () => {
      root.render(<Probe />)
    })
  }
  const hook = () => {
    if (rail === null) throw new Error('rail hook is not rendered')
    return rail
  }
  const run = async (handler: () => void) => {
    await act(async () => {
      handler()
    })
  }

  await commit()

  return {
    scrolls,
    offsets,
    detaches,
    reveals,
    hook,
    run,
    settle: async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 400))
      })
    },
    update: async (patch: Partial<RailArgs>) => {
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

describe('useTranscriptRail jump', () => {
  it('jumps straight to a mark the loaded window already holds', async () => {
    const mounted = await mountRail()

    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'r2' }))

    expect(mounted.scrolls).toEqual([{ index: 2, viewPosition: 0.5, animated: true }])
    expect(mounted.detaches).toHaveLength(1)
    expect(mounted.reveals).toEqual([])
    await mounted.unmount()
  })

  it('widens the window to a mark it does not hold, then jumps to it', async () => {
    const mounted = await mountRail({ scrollRows: rowsOf(['r4', 'r5']) })

    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'r1' }))

    expect(mounted.reveals).toEqual(['r1'])
    expect(mounted.scrolls).toEqual([])

    await mounted.update({ scrollRows: rowsOf(['r1', 'r2', 'r3', 'r4', 'r5']) })

    expect(mounted.scrolls).toEqual([{ index: 0, viewPosition: 0.5, animated: true }])
    await mounted.unmount()
  })

  it('orders the marks of the whole transcript, not only the loaded window', async () => {
    const mounted = await mountRail({ scrollRows: rowsOf(['r4', 'r5']) })

    expect(mounted.hook().railProps.rows.map((row) => row.id)).toEqual([
      'r0',
      'r1',
      'r2',
      'r3',
      'r4',
      'r5',
    ])
    expect(mounted.hook().railProps.windowFirstId).toBe('r4')
    await mounted.unmount()
  })
})

describe('useTranscriptRail visibility', () => {
  it('reports the rail as visible until it hides again', async () => {
    const mounted = await mountRail()
    expect(mounted.hook().visible).toBe(false)

    await mounted.run(() => mounted.hook().railProps.onVisibleChange(true))
    expect(mounted.hook().visible).toBe(true)

    await mounted.run(() => mounted.hook().railProps.onVisibleChange(false))
    expect(mounted.hook().visible).toBe(false)
    await mounted.unmount()
  })
})

describe('useTranscriptRail failed jump', () => {
  it('scrolls to the estimated offset, then lands the jump on the retry', async () => {
    const mounted = await mountRail({}, { failFromIndex: 4 })

    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'r4' }))
    expect(mounted.scrolls).toEqual([{ index: 4, viewPosition: 0.5, animated: true }])
    expect(mounted.offsets).toEqual([{ offset: 180, animated: false }])

    await mounted.settle()

    expect(mounted.scrolls).toEqual([
      { index: 4, viewPosition: 0.5, animated: true },
      { index: 4, viewPosition: 0.5, animated: true },
    ])
    expect(mounted.offsets).toHaveLength(1)
    await mounted.unmount()
  })

  it('stops retrying a jump the list never measures', async () => {
    const mounted = await mountRail({}, { alwaysFail: true })

    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'r4' }))
    await mounted.settle()

    expect(mounted.scrolls).toHaveLength(4)
    expect(mounted.offsets).toHaveLength(3)
    await mounted.unmount()
  })
})

describe('useTranscriptRail release', () => {
  it('loads through an unloaded mark, then jumps once its row arrives', async () => {
    const loaded: number[] = []
    const mounted = await mountRail({
      scrollRows: rowsOf(['r4', 'r5']),
      marks: [
        { key: 'p0', seq: 1, preview: 'p0', text: 'p0', loaded: false },
        { key: 'r5', seq: 9, preview: 'r5', text: 'r5', loaded: true },
      ],
      onRevealMark: async (mark: RailPromptMark) => {
        loaded.push(mark.seq)
      },
    })

    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'p0' }))

    expect(loaded).toEqual([1])
    expect(mounted.scrolls).toEqual([])
    expect(mounted.reveals).toEqual([])

    await mounted.update({ scrollRows: rowsOf(['p0', 'r4', 'r5']) })

    expect(mounted.scrolls).toEqual([{ index: 0, viewPosition: 0.5, animated: true }])
    await mounted.unmount()
  })

  it('jumps a loaded mark without loading anything', async () => {
    const loaded: number[] = []
    const mounted = await mountRail({
      onRevealMark: async (mark: RailPromptMark) => {
        loaded.push(mark.seq)
      },
    })

    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'r3' }))

    expect(loaded).toEqual([])
    expect(mounted.scrolls).toEqual([{ index: 3, viewPosition: 0.5, animated: true }])
    await mounted.unmount()
  })
})

describe('useTranscriptRail centring', () => {
  it('tops a row taller than the viewport and centres one that fits', async () => {
    const mounted = await mountRail()
    const scroll = (height: number) =>
      ({
        nativeEvent: { layoutMeasurement: { height } },
      }) as unknown as NativeSyntheticEvent<NativeScrollEvent>
    const layout = (id: string, height: number) =>
      mounted.hook().handleItemLayout({ id, event: { nativeEvent: { layout: { height } } } })

    await mounted.run(() => mounted.hook().handleScroll(scroll(600)))
    await mounted.run(() => {
      layout('r1', 1200)
      layout('r3', 200)
    })

    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'r1' }))
    await mounted.run(() => mounted.hook().railProps.onJump({ key: 'r3' }))

    expect(mounted.scrolls).toEqual([
      { index: 1, viewPosition: 0, animated: true },
      { index: 3, viewPosition: 0.5, animated: true },
    ])
    await mounted.unmount()
  })
})
