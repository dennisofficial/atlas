export type TSessionPillFrame = {
  left: number
  right: number
  width: number
}

type Listener = () => void

const listeners = new Set<Listener>()

let lastFrame: TSessionPillFrame | null = null

export const lastSessionPillFrame = (): TSessionPillFrame | null => lastFrame

export const subscribeSessionPillFrame = (listener: Listener) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const rememberSessionPillFrame = ({ left, width }: { left: number; width: number }) => {
  const frame = {
    left: Math.round(left),
    right: Math.round(left + width),
    width: Math.round(width),
  }
  if (
    lastFrame !== null &&
    lastFrame.left === frame.left &&
    lastFrame.right === frame.right &&
    lastFrame.width === frame.width
  )
    return
  lastFrame = frame
  for (const listener of listeners) listener()
}
