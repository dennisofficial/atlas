import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common'
import {
  COMMAND_OUTPUT_TAIL_CHARACTERS,
  type CommandOutputFrame,
  type CommandOutputWatch,
} from '@dltech/atlas-protocol'
import { COMMAND_OUTPUT_BUS, type CommandOutputBus } from '../../../agent'
import { DrainStateService } from '../health/drain-state.service'
import { leasedFrames, WATCH_LEASE_RENEW_EVERY_MS } from './leased-frames'
import { SessionsService } from './sessions.service'

const BUS_ABSENT = 'command output is not running in this process'

const QUEUED_FRAMES = 64

export type CommandOutputWatchArgs = {
  userId: string
  sessionId: string
  callId: string
  signal?: AbortSignal | undefined
}

type Seen = { epoch: number; source: string; end: number }

const skipsOutput = (args: { frame: CommandOutputFrame; seen: Seen | undefined }): boolean => {
  const { frame, seen } = args
  if (frame.text.length >= COMMAND_OUTPUT_TAIL_CHARACTERS) return false
  return frame.offset > (seen?.source === frame.source ? seen.end : 0)
}

@Injectable()
export class CommandOutputService {
  constructor(
    private readonly sessions: SessionsService,
    private readonly drain: DrainStateService,
    @Optional() @Inject(COMMAND_OUTPUT_BUS) private readonly bus: CommandOutputBus | null = null,
    @Optional() private readonly renewEveryMs: number = WATCH_LEASE_RENEW_EVERY_MS,
  ) {}

  async *watch(args: CommandOutputWatchArgs): AsyncGenerator<CommandOutputFrame> {
    await this.sessions.requireOwnedSession(args)
    const { bus } = this
    if (bus === null) throw new ServiceUnavailableException(BUS_ABSENT)
    const call = { sessionId: args.sessionId, callId: args.callId }
    let seen: Seen | undefined
    let lease: Pick<CommandOutputWatch, 'watcherId' | 'ttlMs'> | undefined
    const requestUnseen = async (): Promise<void> => {
      if (lease === undefined) return
      await bus.requestWatch({
        ...call,
        ...lease,
        ...(seen === undefined ? {} : { seen: { source: seen.source, end: seen.end } }),
      })
    }
    const frames = leasedFrames<CommandOutputFrame>({
      subscribe: (listener) => bus.subscribe({ call, listener }),
      requestWatch: (next) => {
        lease = next
        return requestUnseen()
      },
      capacity: QUEUED_FRAMES,
      renewEveryMs: this.renewEveryMs,
      signals: [args.signal, this.drain.signal],
    })
    for await (const frame of frames) {
      if (seen !== undefined && frame.epoch < seen.epoch) continue
      if (skipsOutput({ frame, seen })) {
        void requestUnseen()
        continue
      }
      const end = frame.offset + frame.text.length
      if (seen?.source === frame.source && end <= seen.end) continue
      seen = { epoch: frame.epoch, source: frame.source, end }
      yield frame
    }
  }
}
