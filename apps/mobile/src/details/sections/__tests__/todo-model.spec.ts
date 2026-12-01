import { describe, expect, it } from 'bun:test'
import { EPlanStatus, type PlanTask } from '@dltech/atlas-core'

import { todoFoldLabelOf, todoViewOf } from '../todo-model'

const task = (ordinal: number, status: EPlanStatus, activeForm?: string): PlanTask => ({
  ordinal,
  text: `Task ${ordinal}`,
  status,
  ...(activeForm === undefined ? {} : { activeForm }),
})

describe('todoViewOf', () => {
  it('counts the done tasks in the title', () => {
    const tasks = [
      task(1, EPlanStatus.Completed),
      task(2, EPlanStatus.InProgress),
      task(3, EPlanStatus.Pending),
    ]
    expect(todoViewOf({ tasks, expanded: false }).title).toBe('1 / 3 tasks')
  })

  it('labels the active task with its active form', () => {
    const tasks = [task(1, EPlanStatus.InProgress, 'Doing task 1'), task(2, EPlanStatus.Pending)]
    const { rows } = todoViewOf({ tasks, expanded: false })
    expect(rows.map((row) => row.label)).toEqual(['Doing task 1', 'Task 2'])
  })

  it('folds earlier done tasks and unfolds them on demand', () => {
    const tasks = [
      task(1, EPlanStatus.Completed),
      task(2, EPlanStatus.Completed),
      task(3, EPlanStatus.Completed),
      task(4, EPlanStatus.Completed),
      task(5, EPlanStatus.InProgress),
    ]
    const folded = todoViewOf({ tasks, expanded: false })
    expect(folded.hidden).toBe(2)
    expect(folded.rows.map((row) => row.key)).toEqual([3, 4, 5])
    expect(todoViewOf({ tasks, expanded: true }).rows.map((row) => row.key)).toEqual([
      1, 2, 3, 4, 5,
    ])
  })
})

describe('todoFoldLabelOf', () => {
  it('names the hidden count, then offers fewer', () => {
    expect(todoFoldLabelOf({ hidden: 2, expanded: false })).toBe('2 earlier done')
    expect(todoFoldLabelOf({ hidden: 2, expanded: true })).toBe('Show fewer')
  })
})
