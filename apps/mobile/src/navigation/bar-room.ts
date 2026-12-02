export type TBarRoom = {
  barWidth: number
  leading: number
  trailing: number
  safeLeading: number
  safeTrailing: number
  occludedLeading: number
  occludedTrailing: number
}

type Listener = () => void

const listeners = new Set<Listener>()

let lastReportedRoom: TBarRoom | null = null

export const lastBarRoom = (): TBarRoom | null => lastReportedRoom

export const subscribeBarRoom = (listener: Listener) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const rememberBarRoom = (room: TBarRoom) => {
  lastReportedRoom = room
  for (const listener of listeners) listener()
}
