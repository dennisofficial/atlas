export type ArchiveCursor = { sessionId: string; createdAt: string }

export type ArchivePageItem = { sessionId: string; createdAt: string }

export type ArchiveListRequest = {
  archivedOnly: true
  limit: number
  projectId?: string
  search?: string
  after?: ArchiveCursor
}

export const archiveListRequestOf = ({
  projectId,
  search,
  after,
  limit,
}: {
  projectId?: string | null | undefined
  search?: string | null | undefined
  after?: ArchiveCursor | null | undefined
  limit: number
}): ArchiveListRequest => {
  const trimmedSearch = search?.trim() ?? ''
  return {
    archivedOnly: true,
    limit,
    ...(projectId === undefined || projectId === null || projectId.length === 0
      ? {}
      : { projectId }),
    ...(trimmedSearch.length === 0 ? {} : { search: trimmedSearch }),
    ...(after === undefined || after === null ? {} : { after }),
  }
}

export const archiveLastCursorOf = <TPage extends ArchivePageItem>(
  page: readonly TPage[],
): ArchiveCursor | undefined => {
  const last = page.at(-1)
  return last === undefined ? undefined : { sessionId: last.sessionId, createdAt: last.createdAt }
}

export const archiveNextCursorOf = <TPage extends ArchivePageItem>({
  page,
  limit,
}: {
  page: readonly TPage[]
  limit: number
}): ArchiveCursor | undefined => (page.length < limit ? undefined : archiveLastCursorOf(page))

export const archiveHasMoreOf = ({ count, limit }: { count: number; limit: number }): boolean =>
  count >= limit

export const archiveAppendPage = <TItem extends ArchivePageItem>({
  items,
  page,
}: {
  items: readonly TItem[]
  page: readonly TItem[]
}): readonly TItem[] => {
  const seen = new Set(items.map((item) => item.sessionId))
  const added = page.filter((item) => !seen.has(item.sessionId))
  return added.length === 0 ? items : [...items, ...added]
}
