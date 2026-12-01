export type TSpringPhysics = { mass: number; stiffness: number; damping: number }

// Apple's duration/bounce spring to physics, WWDC23 "Animate with springs" at 19:26:
// https://developer.apple.com/videos/play/wwdc2023/10158/
export const appleSpringOf = ({
  duration,
  bounce,
}: {
  duration: number
  bounce: number
}): TSpringPhysics => {
  const stiffness = ((2 * Math.PI) / duration) ** 2
  const damping =
    bounce >= 0
      ? (4 * Math.PI * (1 - bounce)) / duration
      : (4 * Math.PI) / (duration + 4 * Math.PI * bounce)
  return { mass: 1, stiffness, damping }
}

export const DETAILS_OPEN_SPRING = appleSpringOf({ duration: 0.35, bounce: 0 })
export const DETAILS_CLOSE_MS = 150
export const DETAILS_GLASS_OPEN_SECONDS = 0.3
export const DETAILS_GLASS_CLOSE_SECONDS = DETAILS_CLOSE_MS / 1000
export const DETAILS_FROM_SCALE = 0.94
