import { EDesktopShortcut, type DesktopShortcut } from './desktop-shortcut'

export enum EShortcutTargetKind {
  Browser = 'browser',
  File = 'file',
}

export type ShortcutTarget = {
  kind: EShortcutTargetKind
  element: () => Element | null
  paneId: () => string | undefined
  run: (shortcut: DesktopShortcut) => boolean
}

export type ShortcutDispatch = {
  shortcut: DesktopShortcut
  activeElement?: Element | null
  all?: ReadonlySet<ShortcutTarget>
  modalOpen?: boolean
  isVisible?: (element: Element) => boolean
}

const targets = new Set<ShortcutTarget>()

export function registerShortcutTarget(target: ShortcutTarget): () => void {
  targets.add(target)
  return () => {
    targets.delete(target)
  }
}

export function resetShortcutTargets(): void {
  targets.clear()
}

const visibleInDom = (element: Element): boolean =>
  element.isConnected && element.getClientRects().length > 0

const holds = (args: { element: Element; active: Element | null }): boolean =>
  args.active !== null && args.element.contains(args.active)

const MODAL_SELECTOR =
  '[aria-modal="true"], [data-slot="alert-dialog-content"], [data-slot="dialog-content"], [data-slot="sheet-content"], [data-slot="drawer-content"]'

export const modalOpenOf = (args: { view: Document; panes?: readonly Element[] }): boolean => {
  const { view, panes = [] } = args
  return [...view.querySelectorAll(MODAL_SELECTOR)].some(
    (modal) => modal.getClientRects().length > 0 && !panes.some((pane) => modal.contains(pane)),
  )
}

export function dispatchShortcut(dispatch: ShortcutDispatch): boolean {
  if (dispatch.modalOpen === true) return false
  const isVisible = dispatch.isVisible ?? visibleInDom
  const visible = [...(dispatch.all ?? targets)].filter((target) => {
    const element = target.element()
    return element !== null && isVisible(element)
  })
  const elements = visible
    .map((target) => target.element())
    .filter((element): element is Element => element !== null)
  const view =
    dispatch.activeElement?.ownerDocument ??
    elements[0]?.ownerDocument ??
    (typeof document === 'undefined' ? undefined : document)
  const modalOpen =
    dispatch.modalOpen ?? (view === undefined ? false : modalOpenOf({ view, panes: elements }))
  if (modalOpen) return false
  const { paneId } = dispatch.shortcut
  if (paneId !== undefined) {
    const owned = visible.find(
      (target) => target.kind === EShortcutTargetKind.Browser && target.paneId() === paneId,
    )
    return owned === undefined ? false : owned.run(dispatch.shortcut)
  }
  const focused = visible.find(
    (target) =>
      target.kind === EShortcutTargetKind.Browser &&
      holds({ element: target.element() as Element, active: dispatch.activeElement ?? null }),
  )
  if (focused !== undefined) return focused.run(dispatch.shortcut)
  if (dispatch.shortcut.action !== EDesktopShortcut.CloseTab) return false
  const file = visible.find((target) => target.kind === EShortcutTargetKind.File)
  return file === undefined ? false : file.run(dispatch.shortcut)
}
