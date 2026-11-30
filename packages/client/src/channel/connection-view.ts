export enum EConnectionView {
  Connected = 'connected',
  Waking = 'waking',
  Reconnecting = 'reconnecting',
  Updating = 'updating',
  Disconnected = 'disconnected',
  Detached = 'detached',
  Parked = 'parked',
}

export type ConnectionView = { state: EConnectionView; detail: string | null }

export const sameConnectionView = (args: {
  left: ConnectionView
  right: ConnectionView
}): boolean => args.left.state === args.right.state && args.left.detail === args.right.detail

const WAKES_ON_SEND: ReadonlySet<EConnectionView> = new Set([
  EConnectionView.Parked,
  EConnectionView.Waking,
  EConnectionView.Updating,
  EConnectionView.Disconnected,
])

/** A send in one of these states queues locally and wakes the sandbox instead of hitting the wire. */
export const wakesOnSend = (state: EConnectionView): boolean => WAKES_ON_SEND.has(state)

const IN_TRANSITION: ReadonlySet<EConnectionView> = new Set([
  EConnectionView.Waking,
  EConnectionView.Reconnecting,
  EConnectionView.Updating,
])

/** The container is mid-move: the UI shows a spinner and names what it is doing. */
export const isTransitioning = (state: EConnectionView): boolean => IN_TRANSITION.has(state)
