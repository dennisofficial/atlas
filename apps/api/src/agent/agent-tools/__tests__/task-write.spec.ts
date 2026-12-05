import { describe, expect, it } from 'bun:test'

import { EPlanStatus, PLAN_TASK_LIMIT, toThreadId, type PlanTask } from '@dltech/atlas-core'

import { TASK_CHARACTER_BUDGET, TASK_WORD_BUDGET, TaskWriteTool } from '../task-write'

const invoke = (
  tool: TaskWriteTool,
  input: unknown,
): Promise<{ ok: boolean; [key: string]: unknown }> =>
  tool.invoke({
    input,
    signal: new AbortController().signal,
    idempotencyKey: 'key-1',
    projectDirectory: '/work/repo',
    activeWorktree: undefined,
    threadId: toThreadId('thr_1'),
  }) as Promise<{ ok: boolean; [key: string]: unknown }>

const tool = new TaskWriteTool()

describe('TaskWriteTool', () => {
  it('is the tool the host prompt names', () => {
    expect(tool.name).toBe('task_write')
  })

  it('renders the whole list with the position as the number', async () => {
    const outcome = await invoke(tool, {
      tasks: [
        { text: 'Read the spec', status: 'completed' },
        { text: 'Build the tool', status: 'in_progress', activeForm: 'Building the tool' },
        { text: 'Open the PR' },
      ],
    })

    expect(outcome.ok).toBe(true)
    const tasks = (outcome.output as { tasks: readonly PlanTask[] }).tasks
    expect(tasks.map((task) => task.ordinal)).toEqual([1, 2, 3])
    expect(tasks[2]?.status).toBe(EPlanStatus.Pending)
    expect(String(outcome.modelText)).toContain(
      '#2 [in_progress] Build the tool (active: Building the tool)',
    )
    expect(String(outcome.modelText)).toContain('#3 [pending] Open the PR')
  })

  it('accepts an empty plan, which clears the checklist', async () => {
    const outcome = await invoke(tool, { tasks: [] })

    expect(outcome.ok).toBe(true)
    expect(String(outcome.modelText)).toBe('No task list yet.')
  })

  it('refuses more tasks than the panel holds', async () => {
    const tasks = Array.from({ length: PLAN_TASK_LIMIT + 1 }, (_, index) => ({
      text: `task ${index}`,
    }))

    const outcome = await invoke(tool, { tasks })

    expect(outcome.ok).toBe(false)
  })

  it('asks for tasks short enough to read at a glance', () => {
    expect(tool.description).toContain(
      `2 to ${TASK_WORD_BUDGET} words and no more than ${TASK_CHARACTER_BUDGET} characters`,
    )
    expect(tool.description).toContain('`Fix the token refresh` becomes `Fixing the token refresh`')
  })

  it('gives good examples that fit the budget', () => {
    const examples = ['Fix the token refresh', 'Add the retry test', 'Check prod health']
    for (const example of examples) {
      expect(example.split(' ').length).toBeLessThanOrEqual(TASK_WORD_BUDGET)
      expect(example.length).toBeLessThanOrEqual(TASK_CHARACTER_BUDGET)
      expect(tool.description).toContain(`\`${example}\``)
    }
  })

  it('refuses a task that is a paragraph', async () => {
    const outcome = await invoke(tool, { tasks: [{ text: 'x'.repeat(121) }] })

    expect(outcome.ok).toBe(false)
  })
})
