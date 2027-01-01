import { type BacklogMove, backlogMoveOf, movedItems } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary, BacklogOutcome } from '@dltech/atlas-protocol'

export const BACKLOG_MOVE_FAILED = 'The new order could not be saved.'

export type TSaveBacklogMove = (move: BacklogMove) => Promise<BacklogOutcome>

type TItems = readonly BacklogItemSummary[]

type TWatcher = {
  saved: (move: BacklogMove) => void
  drained: (failure: string | null) => void
}

type TProjectMoves = {
  tail: Promise<void>
  pending: BacklogMove[]
  failure: string | null
  watchers: Set<TWatcher>
}

export type IBacklogOrderView = {
  load: (items: TItems) => void
  move: (args: { number: number; to: number; save: TSaveBacklogMove }) => Promise<void>
  close: () => void
}

const failureOf = async ({
  save,
  move,
}: {
  save: TSaveBacklogMove
  move: BacklogMove
}): Promise<string | null> => {
  try {
    const outcome = await save(move)
    return outcome.ok ? null : outcome.message
  } catch {
    return BACKLOG_MOVE_FAILED
  }
}

const replayed = ({ items, moves }: { items: TItems; moves: readonly BacklogMove[] }): TItems =>
  moves.reduce<TItems>((next, move) => movedItems({ items: next, move }), items)

export const createBacklogMoveQueue = ({
  onUnwatchedFailure,
}: {
  onUnwatchedFailure: (message: string) => void
}) => {
  const projects = new Map<string, TProjectMoves>()

  const projectOf = (projectId: string): TProjectMoves => {
    const known = projects.get(projectId)
    if (known !== undefined) return known
    const created: TProjectMoves = {
      tail: Promise.resolve(),
      pending: [],
      failure: null,
      watchers: new Set(),
    }
    projects.set(projectId, created)
    return created
  }

  const handleDrained = (project: TProjectMoves) => {
    const { failure } = project
    project.failure = null
    if (project.watchers.size > 0) {
      for (const watcher of project.watchers) watcher.drained(failure)
      return
    }
    if (failure !== null) onUnwatchedFailure(failure)
  }

  const send = ({
    project,
    move,
    save,
  }: {
    project: TProjectMoves
    move: BacklogMove
    save: TSaveBacklogMove
  }): Promise<void> => {
    project.pending.push(move)
    project.tail = project.tail.then(async () => {
      const failure = await failureOf({ save, move })
      project.pending.shift()
      if (failure === null) for (const watcher of project.watchers) watcher.saved(move)
      else project.failure ??= failure
      if (project.pending.length === 0) handleDrained(project)
    })
    return project.tail
  }

  const open = ({
    projectId,
    onOrder,
    onFailure,
    onSettled,
  }: {
    projectId: string
    onOrder: (items: TItems) => void
    onFailure: (message: string | null) => void
    onSettled: () => void
  }): IBacklogOrderView => {
    const project = projectOf(projectId)
    let shown: TItems | null = null
    let confirmed: TItems = []

    const show = (items: TItems) => {
      shown = items
      onOrder(items)
    }

    const watcher: TWatcher = {
      saved: (move) => {
        confirmed = movedItems({ items: confirmed, move })
      },
      drained: (failure) => {
        if (failure !== null) {
          show(confirmed)
          onFailure(failure)
        }
        onSettled()
      },
    }
    project.watchers.add(watcher)

    return {
      load: (items) => {
        if (shown !== null && project.pending.length > 0) return
        confirmed = items
        show(replayed({ items, moves: project.pending }))
      },
      move: async ({ number, to, save }) => {
        if (shown === null) return
        const move = backlogMoveOf({ numbers: shown.map((item) => item.number), number, to })
        if (move === undefined) return
        onFailure(null)
        show(movedItems({ items: shown, move }))
        await send({ project, move, save })
      },
      close: () => {
        project.watchers.delete(watcher)
      },
    }
  }

  return { open }
}
