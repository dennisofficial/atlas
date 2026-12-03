import { sandboxStatusIsTransitional } from '@dltech/atlas-core'
import type { StreamServerMessage } from '@dltech/atlas-protocol'

type ViewFrame = Extract<StreamServerMessage, { type: 'view' }>

export type SandboxStatusRefresh = (args: { sessionId: string }) => void

type SandboxObservation = { known: false } | { known: true; status: string | undefined }

const sandboxStatusOf = (frame: ViewFrame): SandboxObservation => {
  if (frame.name === 'session') return { known: true, status: frame.value.status.sandbox?.status }
  if (frame.name === 'status') return { known: true, status: frame.value.sandbox?.status }
  return { known: false }
}

export const refreshedFollowFrames = async function* (args: {
  frames: AsyncGenerator<StreamServerMessage>
  sessionId: string
  refresh: SandboxStatusRefresh | undefined
}): AsyncGenerator<StreamServerMessage> {
  let transitional = false
  for await (const frame of args.frames) {
    if (frame.type === 'view') {
      const observation = sandboxStatusOf(frame)
      if (observation.known) transitional = sandboxStatusIsTransitional(observation.status)
      if (observation.known && transitional) args.refresh?.({ sessionId: args.sessionId })
    }
    if (frame.type === 'pong' && transitional) args.refresh?.({ sessionId: args.sessionId })
    yield frame
  }
}
