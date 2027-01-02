import { ELane, type ToolOutcome } from '@dltech/atlas-core'
import type { EBrowserAction, EBrowserPlace } from '@dltech/atlas-protocol/mac-link'

import { browserFaultOf } from './browser-fault'

const FAILURE_HEADING = 'The browser action failed, quoted as data:'

const INVALID_REQUEST = 'Invalid browser request'

const OLD_MAC_HINT =
  'The Atlas Mac app may be older than this browser action or field. Ask the operator to update the Mac app, or use an older form of the action.'

export const explainedReasonOf = (reason: string): string =>
  reason === INVALID_REQUEST ? `${reason}. ${OLD_MAC_HINT}` : reason

export const noticed = ({ text, notice }: { text: string; notice: string | undefined }): string =>
  notice === undefined ? text : `${text}\n${notice}`

export const failureOf = (args: { reason: string; action: EBrowserAction }): ToolOutcome => ({
  ok: false,
  reason: args.reason,
  spanDetail: { 'browser.action': args.action },
})

export const quotedFailureOf = (args: {
  reason: string
  action: EBrowserAction
  host?: string | undefined
  notice?: string | undefined
  place?: EBrowserPlace | undefined
}): ToolOutcome => ({
  ok: false,
  reason: noticed({ text: `${FAILURE_HEADING} ${args.reason}`, notice: args.notice }),
  envelope: {
    lane: ELane.Untrusted,
    source: args.host ?? `browser ${args.action}`,
    body: args.reason,
  },
  spanDetail: {
    'browser.action': args.action,
    'browser.fault': browserFaultOf(args.reason),
    ...(args.place === undefined ? {} : { 'browser.place': args.place }),
  },
})
