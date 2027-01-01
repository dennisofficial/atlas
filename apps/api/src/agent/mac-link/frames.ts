import type { MacClientFrame, MacHostFrame } from '@dltech/atlas-protocol/mac-link'

export type SettledFrame = Extract<
  MacClientFrame,
  { type: 'opened' | 'open-failed' | 'rpc' | 'closed' }
>

export type RelayedFrame = Extract<MacHostFrame, { type: 'open' | 'rpc' | 'close' }>

export const settles = (frame: MacHostFrame | MacClientFrame): frame is SettledFrame =>
  frame.type === 'opened' ||
  frame.type === 'open-failed' ||
  frame.type === 'rpc' ||
  frame.type === 'closed'
