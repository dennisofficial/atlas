export const BACKLOG_SEARCH_MAX = 400
export const BACKLOG_SEARCH_DEBOUNCE_MS = 250

export const backlogSearchOf = (text: string): string => text.trim().slice(0, BACKLOG_SEARCH_MAX)

const narrowingHintOf = ({
  search,
  searchable,
  find,
}: {
  search: string
  searchable: boolean
  find: string
}): string => {
  if (!searchable) return ''
  return search === '' ? ` Search to find ${find}.` : ' Type more to narrow the search.'
}

export const openCutOffNoteOf = ({
  shown,
  total,
  search,
  searchable,
}: {
  shown: number
  total: number
  search: string
  searchable: boolean
}): string | null => {
  if (total <= shown) return null
  const noun = search === '' ? 'open items' : 'open matches'
  const hint = narrowingHintOf({ search, searchable, find: 'the others' })
  return `Showing ${shown} of ${total} ${noun}.${hint}`
}

export const closedCutOffNoteOf = ({
  shown,
  total,
  search,
  searchable,
}: {
  shown: number
  total: number
  search: string
  searchable: boolean
}): string | null => {
  if (total <= shown) return null
  const noun = search === '' ? `${total}` : `${total} matches`
  const hint = narrowingHintOf({ search, searchable, find: 'older ones' })
  return `The ${shown} most recently closed of ${noun}.${hint}`
}

export const reorderCutOffNoteOf = ({
  hidden,
  total,
}: {
  hidden: number
  total: number
}): string | null =>
  hidden > 0 ? `Only the first ${total - hidden} of ${total} open items can be moved here.` : null
