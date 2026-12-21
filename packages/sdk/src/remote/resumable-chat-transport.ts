import { DefaultChatTransport } from 'ai'
import type {
  HttpChatTransportInitOptions,
  PrepareReconnectToStreamRequest,
  UIMessage,
  UIMessageChunk,
} from 'ai'

import { resumeChunks } from './resume-chunks'

export type ResumableChatTransportOptions<UI_MESSAGE extends UIMessage> =
  HttpChatTransportInitOptions<UI_MESSAGE> & {
    /** The resume point a reload read with `resumePointOf`, so its last message is replaced. */
    resumeFrom?: number | undefined
  }

type ReconnectRequest = Awaited<ReturnType<PrepareReconnectToStreamRequest>>

type HeaderInit = ConstructorParameters<typeof Headers>[0]

const withResume = (headers: HeaderInit, resumeFrom: number): Headers => {
  const next = new Headers(headers)
  next.set('Last-Event-ID', String(resumeFrom))
  return next
}

/**
 * A `DefaultChatTransport` that reads the `id:` line of a resumable UI stream and sends it back as
 * `Last-Event-ID` on `reconnectToStream`, so a dropped connection or a reload replays the message
 * that was open. The replay resets `useChat`'s state, which is the AI SDK's own resume contract.
 */
export class ResumableChatTransport<
  UI_MESSAGE extends UIMessage = UIMessage,
> extends DefaultChatTransport<UI_MESSAGE> {
  private readonly resume: { value: number | undefined }

  constructor(options: ResumableChatTransportOptions<UI_MESSAGE> = {}) {
    const { resumeFrom, ...rest } = options
    super(rest)
    this.resume = { value: resumeFrom }
    const prepare = rest.prepareReconnectToStreamRequest
    this.prepareReconnectToStreamRequest = async (args) => {
      const prepared = await prepare?.(args)
      const resumeFrom = this.resume.value
      if (resumeFrom === undefined) return { ...(prepared ?? {}) }
      const headers = withResume(prepared?.headers ?? args.headers, resumeFrom)
      return { ...(prepared ?? {}), headers } satisfies ReconnectRequest
    }
  }

  get resumeFrom(): number | undefined {
    return this.resume.value
  }

  protected override processResponseStream(
    stream: ReadableStream<Uint8Array<ArrayBufferLike>>,
  ): ReadableStream<UIMessageChunk> {
    return resumeChunks({
      body: stream,
      onResume: (resumeFrom) => {
        this.resume.value = resumeFrom
      },
    })
  }
}
