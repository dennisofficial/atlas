import { z } from 'zod'

import { desktopBridgeOf, watchDesktopBridge } from './desktop-bridge'

const desktopBridgeSchema = z.object({
  vibrancy: z.boolean().optional(),
  nativeBrowser: z.boolean().optional(),
})

const parseBridge = (host: object) =>
  desktopBridgeSchema.safeParse(Reflect.get(host, 'atlasDesktop'))

export function isDesktopHost(host: object): boolean {
  return parseBridge(host).success
}

export function hasNativeBrowser(host: object): boolean {
  const parsed = parseBridge(host)
  return parsed.success && parsed.data.nativeBrowser === true
}

export function applyDesktopAttributes({ root, host }: { root: HTMLElement; host: object }): void {
  const parsed = parseBridge(host)
  if (!parsed.success) return
  root.dataset.desktop = ''
  if (parsed.data.vibrancy === true) root.dataset.vibrancy = ''
  if (parsed.data.nativeBrowser === true) root.dataset.nativeBrowser = ''
}

export function applyFullScreen({
  root,
  fullScreen,
}: {
  root: HTMLElement
  fullScreen: boolean
}): void {
  root.toggleAttribute('data-fullscreen', fullScreen)
}

export function watchFullScreen({
  host,
  onChange,
}: {
  host: object
  onChange: (fullScreen: boolean) => void
}): () => void {
  const bridge = desktopBridgeOf(host)
  const stop = watchDesktopBridge({
    bridge,
    event: 'onFullScreenChange',
    onReport: (fullScreen) => onChange(fullScreen === true),
  })
  const read: unknown = bridge === null ? undefined : Reflect.get(bridge, 'fullScreen')
  if (typeof read === 'function') onChange(read.call(bridge) === true)
  return stop
}
