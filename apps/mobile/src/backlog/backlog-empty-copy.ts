export enum EBacklogScope {
  Project = 'project',
  Filtered = 'filtered',
  Routine = 'routine',
}

export enum EBacklogEmpty {
  FirstRun = 'first-run',
  AllClosed = 'all-closed',
  Filtered = 'filtered',
}

export type IBacklogEmptyCopy = {
  kind: EBacklogEmpty
  title: string
  body: string
  action: string
}

export const ADD_ITEM_LABEL = 'Add item'
export const SHOW_ALL_ROUTINES_LABEL = 'Show all routines'

const SHARED_LIST =
  'Agents and you share this list. Add what is wrong, or let an agent add what it finds. When an agent needs a decision from you, its question shows at the top.'

export const backlogEmptyOf = ({
  scope,
  openCount,
  closedTotal,
  filterName = 'this filter',
}: {
  scope: EBacklogScope
  openCount: number
  closedTotal: number
  filterName?: string | undefined
}): IBacklogEmptyCopy | null => {
  if (openCount > 0) return null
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
