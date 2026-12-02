export type BrowserTabRef = { id: string }

const LAST_NUMBERED_INDEX = 8

const wrapped = (args: { from: number; offset: number; length: number }): number =>
  (((args.from + args.offset) % args.length) + args.length) % args.length

export function relativeBrowserTabId(args: {
  tabs: readonly BrowserTabRef[]
  activeId: string | undefined
  offset: number
}): string | undefined {
  const { tabs, activeId, offset } = args
  const length = tabs.length
  if (length === 0) return undefined
  const at = tabs.findIndex((tab) => tab.id === activeId)
  const from = at < 0 ? (offset > 0 ? -1 : 0) : at
  return tabs[wrapped({ from, offset, length })]?.id
}

export function numberedBrowserTabId(args: {
  tabs: readonly BrowserTabRef[]
  index: number
}): string | undefined {
  const { tabs, index } = args
  if (!Number.isInteger(index) || index < 0 || index > LAST_NUMBERED_INDEX) return undefined
  if (tabs.length === 0) return undefined
  return index === LAST_NUMBERED_INDEX ? tabs[tabs.length - 1]?.id : tabs[index]?.id
}
