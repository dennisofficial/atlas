import type { BrandLogoPick, McpIconCandidates } from '@dltech/atlas-plugin-mcp/core'

import { EIconFetch, fetchIconBytes } from './icon-fetch'
import { bytesOfDataUri, sanitiseIcon, type StoredIcon } from './icon-image'
import type { OAuthFetch } from '../mcp-oauth/types'

export enum EIconSource {
  Stored = 'stored',
  Rejected = 'rejected',
  Transient = 'transient',
}

export type SourceResult =
  | { kind: EIconSource.Stored; icon: StoredIcon }
  | { kind: EIconSource.Rejected }
  | { kind: EIconSource.Transient }

export type SlotIcons = { light?: StoredIcon; dark?: StoredIcon }

export type GatheredIcons = { icons: SlotIcons; transient: boolean }

const REJECTED: SourceResult = { kind: EIconSource.Rejected }

export const storedIconAt = async (args: {
  src: string
  fetch: OAuthFetch
}): Promise<SourceResult> => {
  if (args.src.startsWith('data:')) {
    const bytes = bytesOfDataUri(args.src)
    const icon = bytes === undefined ? undefined : sanitiseIcon(bytes)
    return icon === undefined ? REJECTED : { kind: EIconSource.Stored, icon }
  }
  const fetched = await fetchIconBytes({ url: args.src, fetch: args.fetch })
  if (fetched.kind === EIconFetch.Transient) return { kind: EIconSource.Transient }
  if (fetched.kind === EIconFetch.Rejected) return REJECTED
  const icon = sanitiseIcon(fetched.bytes)
  return icon === undefined ? REJECTED : { kind: EIconSource.Stored, icon }
}

const firstStoredOf = async (args: {
  sources: readonly string[]
  fetch: OAuthFetch
  seen: Map<string, Promise<SourceResult>>
}): Promise<{ icon?: StoredIcon; transient: boolean }> => {
  let transient = false
  for (const src of args.sources) {
    const pending = args.seen.get(src) ?? storedIconAt({ src, fetch: args.fetch })
    args.seen.set(src, pending)
    const result = await pending
    if (result.kind === EIconSource.Stored) return { icon: result.icon, transient }
    transient ||= result.kind === EIconSource.Transient
  }
  return { transient }
}

const gatherSlots = async (args: {
  light: readonly string[]
  dark: readonly string[]
  fetch: OAuthFetch
}): Promise<GatheredIcons> => {
  const seen = new Map<string, Promise<SourceResult>>()
  const light = await firstStoredOf({ sources: args.light, fetch: args.fetch, seen })
  const dark = await firstStoredOf({ sources: args.dark, fetch: args.fetch, seen })
  return {
    icons: {
      ...(light.icon === undefined ? {} : { light: light.icon }),
      ...(dark.icon === undefined ? {} : { dark: dark.icon }),
    },
    transient: light.transient || dark.transient,
  }
}

export const gatherServerIcons = (args: {
  candidates: McpIconCandidates
  fetch: OAuthFetch
}): Promise<GatheredIcons> =>
  gatherSlots({
    light: args.candidates.light.map((icon) => icon.src),
    dark: args.candidates.dark.map((icon) => icon.src),
    fetch: args.fetch,
  })

export const gatherBrandIcons = (args: {
  pick: BrandLogoPick
  fetch: OAuthFetch
}): Promise<GatheredIcons> =>
  gatherSlots({
    light: args.pick.light === undefined ? [] : [args.pick.light],
    dark: args.pick.dark === undefined ? [] : [args.pick.dark],
    fetch: args.fetch,
  })

export const hasIcons = (icons: SlotIcons): boolean =>
  icons.light !== undefined || icons.dark !== undefined
