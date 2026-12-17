import { foldKeyOf, type PluginViewFold, type RecordEvent } from '@dltech/atlas-core'

import type { RecordLoadReport } from './record-load-meter'

const eventBytes = (event: RecordEvent): number => JSON.stringify(event).length

export const eventsBytes = (events: readonly RecordEvent[]): number =>
  events.reduce((total, event) => total + eventBytes(event), 0)

export const NO_VIEWS: readonly PluginViewFold[] = []

let keyWithoutViews: string | undefined

export const foldVersionOfArgs = (args: {
  foldVersion?: string | undefined
  views?: readonly PluginViewFold[] | undefined
}): string => {
  if (args.foldVersion !== undefined) return args.foldVersion
  if (args.views === undefined || args.views.length === 0) {
    keyWithoutViews ??= foldKeyOf({ views: NO_VIEWS })
    return keyWithoutViews
  }
  return foldKeyOf({ views: args.views })
}

export const contextLoadedData = (args: {
  laps: { loadMs: number; prependMs: number }
  read: RecordLoadReport | undefined
}) => ({
  loadMs: Math.round(args.laps.loadMs),
  prependMs: Math.round(args.laps.prependMs),
  ...(args.read === undefined
    ? {}
    : {
        events: args.read.events,
        pages: args.read.pages,
        readMs: args.read.readMs,
        decodeMs: args.read.decodeMs,
        blobMs: args.read.blobMs,
        blobs: args.read.blobs,
        blobBytes: args.read.blobBytes,
      }),
})
