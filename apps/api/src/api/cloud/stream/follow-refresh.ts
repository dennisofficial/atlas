import { sandboxStatusIsTransitional } from '@dltech/atlas-core'
import type { StreamServerMessage } from '@dltech/atlas-protocol'

type ViewFrame = Extract<StreamServerMessage, { type: 'view' }>

export type SandboxStatusRefresh = (args: { sessionId: string }) => void

const sandboxStatusOf = (frame: ViewFrame): string | undefined =>
  frame.name === 'session' ? frame.value.status.sandbox?.status : frame.value.sandbox?.status

export const refreshedFollowFrames = async function* (args: {
  frames: AsyncGenerator<StreamServerMessage>
  sessionId: string
  refresh: SandboxStatusRefresh | undefined
}): AsyncGenerator<StreamServerMessage> {
  let transitional = false
  for await (const frame of args.frames) {
    if (frame.type === 'view') {
      transitional = sandboxStatusIsTransitional(sandboxStatusOf(frame))
      if (transitional) args.refresh?.({ sessionId: args.sessionId })
    }
    if (frame.type === 'pong' && transitional) args.refresh?.({ sessionId: args.sessionId })
    yield frame
  }
}
