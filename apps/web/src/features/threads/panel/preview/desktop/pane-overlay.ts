import type { PaneCommand } from './pane-command'
import { paneNativeEvents, sendPaneCommand } from './pane-client'

const claims = new Map<string, Set<string>>()

let effective = false

const needed = (): boolean => claims.size > 0

const commandOf = (open: boolean): PaneCommand =>
  paneNativeEvents() ? { kind: 'overlay', open } : { kind: 'setObscured', obscured: open }

const publish = (id: string): Promise<boolean> => {
  const open = needed()
  if (open === effective) return Promise.resolve(true)
  effective = open
  return sendPaneCommand({ id, command: commandOf(open) })
}

export function claimPaneOverlay(args: {
  id: string
  source: string
  open: boolean
}): Promise<boolean> {
  const { id, source, open } = args
  const held = claims.get(id) ?? new Set<string>()
  if (!open && !held.has(source)) return Promise.resolve(true)
  if (open) held.add(source)
  else held.delete(source)
  if (held.size === 0) claims.delete(id)
  else claims.set(id, held)
  return publish(id)
}

export function clearPaneOverlay(id: string): Promise<boolean> {
  if (!claims.delete(id)) return Promise.resolve(true)
  return publish(id)
}

export function resetPaneOverlay(): void {
  claims.clear()
  effective = false
}
