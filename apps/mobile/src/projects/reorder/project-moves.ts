import type { IProjectMove } from './reorder-math'

export const MOVE_FAILED = 'The new order could not be saved.'

export type TSaveMove = (move: IProjectMove) => Promise<readonly { id: string }[]>

export const createProjectMoves = ({
  save,
  onOrder,
  onFailure,
}: {
  save: TSaveMove
  onOrder: (ids: string[]) => void
  onFailure: (message: string | null) => void
}) => {
  let latest = 0
  const run = async ({
    move,
    previous,
  }: {
    move: IProjectMove
    previous: string[]
  }): Promise<void> => {
    latest += 1
    const sequence = latest
    onFailure(null)
    onOrder(move.ids)
    try {
      const saved = await save(move)
      if (sequence === latest) onOrder(saved.map((project) => project.id))
    } catch {
      if (sequence !== latest) return
      onOrder(previous)
      onFailure(MOVE_FAILED)
    }
  }
  return { run }
}
