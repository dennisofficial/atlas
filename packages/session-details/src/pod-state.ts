export enum EPodState {
  Starting = 'starting',
  Running = 'running',
  Resuming = 'resuming',
  Parked = 'parked',
  Stopped = 'stopped',
  Failed = 'failed',
}

export type PodResizePhase = 'steady' | 'resizing' | 'waiting' | 'failed'

export interface PodChipStatus {
  state: EPodState
  label?: string
  reason?: string
  vcpus?: number
  podId?: string
  region?: string
  pendingVcpus?: number
  phase?: PodResizePhase
  resizeError?: string
}
