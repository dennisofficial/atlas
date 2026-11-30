import type { PodMcpIconRef, PodMcpServerInfo } from '@dltech/atlas-plugin-sdk'

import { asRecord } from './types'

export const MAX_SERVER_ICONS = 8

const SERVER_INFO_META_KEY = 'io.modelcontextprotocol/serverInfo'

const stringOf = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined

const sizesOf = (value: unknown): readonly string[] | undefined => {
  if (!Array.isArray(value)) return undefined
  if (!value.every((size) => typeof size === 'string')) return undefined
  return value
}

const themeOf = (value: unknown): 'light' | 'dark' | undefined =>
  value === 'light' || value === 'dark' ? value : undefined

const iconOf = (value: unknown): PodMcpIconRef | undefined => {
  const record = asRecord(value)
  const src = stringOf(record?.['src'])
  if (record === undefined || src === undefined) return undefined
  const mimeType = stringOf(record['mimeType'])
  const sizes = sizesOf(record['sizes'])
  const theme = themeOf(record['theme'])
  return {
    src,
    ...(mimeType === undefined ? {} : { mimeType }),
    ...(sizes === undefined ? {} : { sizes }),
    ...(theme === undefined ? {} : { theme }),
  }
}

const iconsOf = (value: unknown): readonly PodMcpIconRef[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const icons = value
    .map(iconOf)
    .filter((icon): icon is PodMcpIconRef => icon !== undefined)
    .slice(0, MAX_SERVER_ICONS)
  return icons.length === 0 ? undefined : icons
}

const locationOf = (initialized: Record<string, unknown>): Record<string, unknown> | undefined =>
  asRecord(initialized['serverInfo']) ??
  asRecord(asRecord(initialized['_meta'])?.[SERVER_INFO_META_KEY])

export const serverInfoOf = (
  initialized: Record<string, unknown> | undefined,
): PodMcpServerInfo | undefined => {
  if (initialized === undefined) return undefined
  const info = locationOf(initialized)
  if (info === undefined) return undefined
  const name = stringOf(info['name'])
  const title = stringOf(info['title'])
  const websiteUrl = stringOf(info['websiteUrl'])
  const icons = iconsOf(info['icons'])
  return {
    ...(name === undefined ? {} : { name }),
    ...(title === undefined ? {} : { title }),
    ...(websiteUrl === undefined ? {} : { websiteUrl }),
    ...(icons === undefined ? {} : { icons }),
  }
}
