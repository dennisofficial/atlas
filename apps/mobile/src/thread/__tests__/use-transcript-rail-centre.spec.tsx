import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native'

import { railRowMarksOf } from '../components/transcript-rail-model'
import { useTranscriptRail } from '../components/use-transcript-rail'
import { EMessageAuthor, ERowKind, type ThreadRow } from '../row-types'

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

type RailArgs = Parameters<typeof useTranscriptRail>[0]
type ScrollArgs = Parameters<NonNullable<RailArgs['listRef']['current']>['scrollToIndex']>[0]

const NOOP = () => undefined

const rowsOf = (ids: readonly string[]): ThreadRow[] =>
  ids.map((id) => ({
    kind: ERowKind.Message,
    id,
    author: EMessageAuthor.You,
    at: undefined,
    text: id,
    streaming: false,
    steer: false,
    attachments: [],
  }))

const scrollOf = (height: number) =>
  ({
    nativeEvent: { layoutMeasurement: { height } },
  }) as unknown as NativeSyntheticEvent<NativeScrollEvent>

const mountRail = async (scrollRows: readonly ThreadRow[]) => {
  const { createRoot } = await import('react-dom/client')
  const scrolls: ScrollArgs[] = []
  const reveals: string[] = []
  const detaches: boolean[] = []
  const allRows = rowsOf(['r0', 'r1', 'r2', 'r3', 'r4', 'r5'])
  const props: RailArgs = {
    scrollRows,
    allRows,
    marks: railRowMarksOf(allRows),
    listRef: {
      current: { scrollToIndex: (args) => scrolls.push(args), scrollToOffset: NOOP },
    },
    topInset: 0,
    bottomInset: 0,
    detachTail: () => detaches.push(true),
    revealRow: (rowId) => reveals.push(rowId),
    onScroll: NOOP,
    onScrollBeginDrag: NOOP,
    onMomentumScrollBegin: NOOP,
  }
  let rail: ReturnType<typeof useTranscriptRail> | null = null
  const Probe = () => {
    rail = useTranscriptRail(props)
    return null
  }
  const root = createRoot(document.createElement('div'))
  const commit = async () => act(async () => root.render(<Probe />))
  await commit()
  const hook = () => {
    if (rail === null) throw new Error('rail hook is not rendered')
    return rail
  }
  return {
    scrolls,
    reveals,
    detaches,
    run: async (handler: () => void) => act(async () => handler()),
    hook,
    showRows: async (rows: readonly ThreadRow[]) => {
      props.scrollRows = rows
      await commit()
    },
    unmount: async () => act(async () => root.unmount()),
  }
}

describe('useTranscriptRail centreRow', () => {
  it('centres the last viewed image inside its row without animation', async () => {
    const mounted = await mountRail(rowsOf(['r0', 'r1', 'r2', 'r3']))
    await mounted.run(() => mounted.hook().handleScroll(scrollOf(600)))

    await mounted.run(() => mounted.hook().centreRow({ rowId: 'r2', focusY: 500 }))

    expect(mounted.scrolls).toEqual([
      { index: 2, viewPosition: 0, viewOffset: -200, animated: false },
    ])
    expect(mounted.detaches).toHaveLength(1)
    await mounted.unmount()
  })

  it('centres the row when the image position is unknown', async () => {
    const mounted = await mountRail(rowsOf(['r0', 'r1', 'r2', 'r3']))

    await mounted.run(() => mounted.hook().centreRow({ rowId: 'r3', focusY: undefined }))

    expect(mounted.scrolls).toEqual([{ index: 3, viewPosition: 0.5, animated: false }])
    await mounted.unmount()
  })

  it('widens the window to a row it does not hold, then centres it', async () => {
    const mounted = await mountRail(rowsOf(['r4', 'r5']))

    await mounted.run(() => mounted.hook().centreRow({ rowId: 'r1', focusY: undefined }))
    expect(mounted.reveals).toEqual(['r1'])

    await mounted.showRows(rowsOf(['r1', 'r2', 'r3', 'r4', 'r5']))
    expect(mounted.scrolls).toEqual([{ index: 0, viewPosition: 0.5, animated: false }])
    await mounted.unmount()
  })
})
