import type { PaneCommand, PaneRect } from './pane-command'
import { paneNativeEvents, sendPaneCommand } from './pane-client'

const claims = new Map<string, Map<string, PaneRect[] | undefined>>()

let effective: string | undefined

const commandOf = (): PaneCommand => {
  const open = claims.size > 0
  if (!paneNativeEvents()) return { kind: 'setObscured', obscured: open }
  const regions: PaneRect[] = []
  for (const sources of claims.values()) {
    for (const rects of sources.values()) {
      if (!rects) return { kind: 'overlay', open }
      regions.push(...rects)
    }
  }
  return open ? { kind: 'overlay', open, regions } : { kind: 'overlay', open }
}

const publish = (id: string): Promise<boolean> => {
  const command = commandOf()
  const next = claims.size === 0 ? 'closed' : JSON.stringify(command)
  if (next === effective) return Promise.resolve(true)
  const previous = effective
  effective = next
  return sendPaneCommand({ id, command }).then((accepted) => {
    if (!accepted && effective === next) effective = previous
    return accepted
  })
}

export function claimPaneOverlay(args: {
  id: string
  source: string
  open: boolean
  regions?: PaneRect[] | undefined
}): Promise<boolean> {
  const { id, source, open } = args
  const held = claims.get(id) ?? new Map<string, PaneRect[] | undefined>()
  if (!open && !held.has(source)) return Promise.resolve(true)
  if (open) held.set(source, args.regions)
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
  effective = undefined
}
