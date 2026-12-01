export type TBarRoom = {
  barWidth: number
  leading: number
  trailing: number
  safeLeading: number
  safeTrailing: number
  occludedLeading: number
  occludedTrailing: number
}

let lastReportedRoom: TBarRoom | null = null

export const lastBarRoom = (): TBarRoom | null => lastReportedRoom

export const rememberBarRoom = (room: TBarRoom) => {
  lastReportedRoom = room
}
