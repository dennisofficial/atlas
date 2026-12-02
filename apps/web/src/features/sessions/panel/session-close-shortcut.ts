import { EDesktopShortcut, type DesktopShortcut } from '@/features/desktop/desktop-shortcut'

export function runSessionCloseShortcut(args: {
  shortcut: DesktopShortcut
  panelOpen: boolean
  showDetails: () => void
  deselect: () => void
}): boolean {
  if (args.shortcut.action !== EDesktopShortcut.CloseTab) return false
  if (args.panelOpen) {
    args.showDetails()
    return true
  }
  args.deselect()
  return true
}
