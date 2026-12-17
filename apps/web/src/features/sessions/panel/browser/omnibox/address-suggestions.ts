import { EPreviewStatus, type PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

import { parseWebUrl } from '@/features/threads/data/preview-browser/web-url'

import type { BrowserLink } from '../profile-types'
import { classifyAddressInput, EAddressInput, searchUrlOf, urlKeyOf } from './address-input'

export enum ESuggestionKind {
  GoTo = 'go-to',
  Search = 'search',
  Bookmark = 'bookmark',
  History = 'history',
  Port = 'port',
  Blocked = 'blocked',
}

export type AddressSuggestion = {
  id: string
  kind: ESuggestionKind
  label: string
  detail: string
  submit: string | null
}

const ROW_LIMIT = 8
const LABEL_LIMIT = 48

const clip = (text: string): string =>
  text.length <= LABEL_LIMIT ? text : `${text.slice(0, LABEL_LIMIT - 1)}…`

const hostOf = (url: string): string => parseWebUrl(url)?.host ?? url

const titleOf = (link: BrowserLink): string => link.title.trim() || hostOf(link.url)

const rankOf = (text: string, query: string): number => {
  if (query === '') return 0
  return text.toLowerCase().startsWith(query) ? 0 : 1
}

const mentions = (values: string[], query: string): boolean =>
  query === '' || values.some((value) => value.toLowerCase().includes(query))

function linkRows(args: {
  links: readonly BrowserLink[]
  kind: ESuggestionKind.Bookmark | ESuggestionKind.History
  query: string
  seen: Set<string>
}): AddressSuggestion[] {
  const { links, kind, query, seen } = args
  const matched = links
    .filter((link) => mentions([titleOf(link), link.url], query))
    .sort((left, right) => {
      const rank = rankOf(titleOf(left), query) - rankOf(titleOf(right), query)
      return rank === 0 ? right.at - left.at : rank
    })
  const rows: AddressSuggestion[] = []
  for (const link of matched) {
    const key = urlKeyOf(link.url)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({
      id: `${kind}:${key}`,
      kind,
      label: clip(titleOf(link)),
      detail: hostOf(link.url),
      submit: link.url,
    })
  }
  return rows
}

function portRows(args: {
  ports: readonly PreviewPort[]
  query: string
  seen: Set<string>
}): AddressSuggestion[] {
  const { ports, query, seen } = args
  const rows: AddressSuggestion[] = []
  for (const port of ports) {
    const number = String(port.port)
    if (!mentions([port.label, number, port.url], query)) continue
    const key = urlKeyOf(port.url)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({
      id: `port:${port.id}`,
      kind: ESuggestionKind.Port,
      label: clip(port.label || `Port ${number}`),
      detail:
        port.status === EPreviewStatus.Live ? `Port ${number}` : `Port ${number}, ${port.status}`,
      submit: port.url,
    })
  }
  return rows
}

function headRow(input: string): AddressSuggestion | null {
  const state = classifyAddressInput(input)
  const text = input.trim()
  if (state === EAddressInput.Navigable) {
    return {
      id: 'go-to',
      kind: ESuggestionKind.GoTo,
      label: clip(text),
      detail: 'Go to address',
      submit: text,
    }
  }
  if (state === EAddressInput.Search) {
    return {
      id: 'search',
      kind: ESuggestionKind.Search,
      label: `Search Google for “${clip(text)}”`,
      detail: '',
      submit: searchUrlOf(text),
    }
  }
  if (state === EAddressInput.Blocked) {
    return {
      id: 'blocked',
      kind: ESuggestionKind.Blocked,
      label: 'Not a web address',
      detail: 'Type a port, a path or a URL',
      submit: null,
    }
  }
  return null
}

export function buildAddressSuggestions(args: {
  input: string
  bookmarks: readonly BrowserLink[]
  history: readonly BrowserLink[]
  ports: readonly PreviewPort[]
  pristine?: boolean
  limit?: number
}): AddressSuggestion[] {
  const query = (args.pristine === true ? '' : args.input).trim().toLowerCase()
  const head = headRow(args.input)
  if (head?.kind === ESuggestionKind.Blocked) return [head]
  const seen = new Set<string>()
  if (head?.submit !== null && head?.submit !== undefined) seen.add(urlKeyOf(head.submit))
  const entries = [
    ...portRows({ ports: args.ports, query, seen }),
    ...linkRows({ links: args.bookmarks, kind: ESuggestionKind.Bookmark, query, seen }),
    ...linkRows({ links: args.history, kind: ESuggestionKind.History, query, seen }),
  ].sort((left, right) => rankOf(left.label, query) - rankOf(right.label, query))
  const rows = head === null ? entries : [head, ...entries]
  return rows.slice(0, args.limit ?? ROW_LIMIT)
}
