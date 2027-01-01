export enum EBacklogScope {
  Project = 'project',
  Filtered = 'filtered',
  Routine = 'routine',
}

export enum EBacklogEmpty {
  FirstRun = 'first-run',
  AllClosed = 'all-closed',
  Filtered = 'filtered',
  NoResults = 'no-results',
}

export type IBacklogEmptyCopy = {
  kind: EBacklogEmpty
  title: string
  body: string
  action: string
}

export const ADD_ITEM_LABEL = 'Add item'
export const SHOW_ALL_ROUTINES_LABEL = 'Show all routines'
export const CLEAR_SEARCH_LABEL = 'Clear search'

const SHARED_LIST =
  'Agents and you share this list. Add what is wrong, or let an agent add what it finds. When an agent needs a decision from you, its question shows at the top.'

export const backlogEmptyOf = ({
  scope,
  openCount,
  closedTotal,
  filterName = 'this filter',
  search = '',
}: {
  scope: EBacklogScope
  openCount: number
  closedTotal: number
  filterName?: string | undefined
  search?: string | undefined
}): IBacklogEmptyCopy | null => {
  if (openCount > 0) return null
  if (search !== '') {
    if (closedTotal > 0) return null
    const searched = scope === EBacklogScope.Filtered ? ` of ${filterName}` : ''
    return {
      kind: EBacklogEmpty.NoResults,
      title: `No items match “${search}”`,
      body: `Search looks at the titles, problems, evidence and reasons${searched}, open and closed.`,
      action: CLEAR_SEARCH_LABEL,
    }
  }
  if (scope === EBacklogScope.Filtered) {
    return {
      kind: EBacklogEmpty.Filtered,
      title: 'No open items here',
      body: `Nothing open for ${filterName}.`,
      action: SHOW_ALL_ROUTINES_LABEL,
    }
  }
  if (closedTotal > 0) {
    return {
      kind: EBacklogEmpty.AllClosed,
      title: 'Nothing open',
      body: 'Everything on this list is shipped or dropped.',
      action: ADD_ITEM_LABEL,
    }
  }
  return {
    kind: EBacklogEmpty.FirstRun,
    title: 'Nothing on the backlog yet',
    body:
      scope === EBacklogScope.Routine
        ? 'Runs of this routine add what they find here, and you can add an item too. When a run needs a decision from you, its question shows here.'
        : SHARED_LIST,
    action: ADD_ITEM_LABEL,
  }
}
