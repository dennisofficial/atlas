import { z } from 'zod'

export enum EDesktopShortcut {
  CloseTab = 'close-tab',
  NewTab = 'new-tab',
  Back = 'back',
  Forward = 'forward',
  Reload = 'reload',
  ReloadIgnoringCache = 'reload-ignore-cache',
  FocusAddress = 'focus-address',
  NextTab = 'next-tab',
  PreviousTab = 'previous-tab',
  SelectTab = 'select-tab',
  ZoomIn = 'zoom-in',
  ZoomOut = 'zoom-out',
  ZoomReset = 'zoom-reset',
  Find = 'find',
  FindNext = 'find-next',
  FindPrevious = 'find-previous',
  Stop = 'stop',
}

export type DesktopShortcut = {
  action: EDesktopShortcut
  paneId?: string
  index?: number
}

const actionSchema = z.enum([
  EDesktopShortcut.CloseTab,
  EDesktopShortcut.NewTab,
  EDesktopShortcut.Back,
  EDesktopShortcut.Forward,
  EDesktopShortcut.Reload,
  EDesktopShortcut.ReloadIgnoringCache,
  EDesktopShortcut.FocusAddress,
  EDesktopShortcut.NextTab,
  EDesktopShortcut.PreviousTab,
  EDesktopShortcut.SelectTab,
  EDesktopShortcut.ZoomIn,
  EDesktopShortcut.ZoomOut,
  EDesktopShortcut.ZoomReset,
  EDesktopShortcut.Find,
  EDesktopShortcut.FindNext,
  EDesktopShortcut.FindPrevious,
  EDesktopShortcut.Stop,
])

const shortcutSchema = z
  .object({
    action: actionSchema,
    paneId: z.string().min(1).optional(),
    index: z.number().int().min(0).max(8).optional(),
  })
  .refine((value) => value.action !== EDesktopShortcut.SelectTab || value.index !== undefined)

export function parseDesktopShortcut(raw: unknown): DesktopShortcut | null {
  const result = shortcutSchema.safeParse(raw)
  return result.success ? result.data : null
}

export const isDesktopShortcut = (action: EDesktopShortcut): boolean =>
  actionSchema.safeParse(action).success
