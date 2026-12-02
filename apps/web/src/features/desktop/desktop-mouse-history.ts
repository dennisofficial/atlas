import { EDesktopShortcut, type DesktopShortcut } from './desktop-shortcut'

export type DesktopShortcutPress = {
  shortcut: DesktopShortcut
  activeElement: Element | null
}

const historyOf = (button: number): DesktopShortcut | null => {
  if (button === 3) return { action: EDesktopShortcut.Back }
  if (button === 4) return { action: EDesktopShortcut.Forward }
  return null
}

export function watchDesktopMouseHistory(args: {
  view: Document
  onShortcut: (press: DesktopShortcutPress) => void
}): () => void {
  const handleMouseDown = (event: MouseEvent) => {
    if (historyOf(event.button) === null) return
    event.preventDefault()
  }

  const handleMouseUp = (event: MouseEvent) => {
    const shortcut = historyOf(event.button)
    if (shortcut === null) return
    const consumed = event.defaultPrevented
    event.preventDefault()
    if (consumed) return
    args.onShortcut({
      shortcut,
      activeElement: event.target instanceof Element ? event.target : null,
    })
  }

  const handleAuxClick = (event: MouseEvent) => {
    if (historyOf(event.button) === null) return
    event.preventDefault()
  }

  args.view.addEventListener('mousedown', handleMouseDown, true)
  args.view.addEventListener('mouseup', handleMouseUp)
  args.view.addEventListener('auxclick', handleAuxClick, true)
  return () => {
    args.view.removeEventListener('mousedown', handleMouseDown, true)
    args.view.removeEventListener('mouseup', handleMouseUp)
    args.view.removeEventListener('auxclick', handleAuxClick, true)
  }
}
