import { RawErrorSampler } from './raw-error-sampler'
import type { TunnelAnswer } from './tunnel-wait'

const defaultRawErrorSampler = new RawErrorSampler()

export type PreviewAnalytics = {
  key: string
  waitUntil: (promise: Promise<unknown>) => void
  capture?: (url: string, init: RequestInit) => Promise<Response>
  rawErrors?: RawErrorSampler
}

export enum ETunnelHoldOutcome {
  Ok = 'ok',
  StartingPage = 'starting_page',
  RawError = 'raw_error',
}

export function trackTunnelHold(args: {
  analytics: PreviewAnalytics | undefined
  answer: TunnelAnswer
  hostname: string
  request: Request
  document: boolean
}): void {
  const { analytics, answer } = args
  if (analytics === undefined || answer.hold === undefined) return
  const outcome = !answer.tunnelError
    ? ETunnelHoldOutcome.Ok
    : args.document
      ? ETunnelHoldOutcome.StartingPage
      : ETunnelHoldOutcome.RawError
  const admitted =
    outcome === ETunnelHoldOutcome.RawError
      ? (analytics.rawErrors ?? defaultRawErrorSampler).admit(args.hostname)
      : { suppressed: 0 }
  if (admitted === undefined) return
  const send = async () => {
    const response = await (analytics.capture ?? fetch)('https://us.i.posthog.com/i/v0/e/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: analytics.key,
        event: 'preview_tunnel_hold',
        distinct_id: `preview:${args.hostname}`,
        properties: {
          preview_hostname: args.hostname,
          tries: answer.hold?.tries,
          hold_ms: answer.hold?.holdMs,
          outcome,
          method: args.request.method,
          document: args.document,
          ...(admitted.suppressed > 0 ? { suppressed: admitted.suppressed } : {}),
          $process_person_profile: false,
        },
      }),
    })
    await response.body?.cancel()
  }
  analytics.waitUntil(send().catch(() => undefined))
}
