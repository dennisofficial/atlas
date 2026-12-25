import { createBatchRun } from './browser-control-batch.js'
import { resultOf } from './browser-control-calls.js'
import { hostOf } from './browser-control-input.js'

const failureOf = (message) => ({ ok: false, message })

const closeTabOf =
  ({ call, id, panes }) =>
  async () => {
    call.closing = true
    panes.apply({ kind: 'close', id })
  }

export const createRuns = ({
  panes,
  targetOf,
  perform,
  pointerOf,
  startOf,
  humanIdOf,
  takenOverMessage,
}) => {
  const runOnTarget = async ({ request, input, call, budgetMs }) => {
    const target = targetOf(request, input)
    if (target.entry === undefined) return failureOf(target.message)
    const { webContents } = target.entry.pane.view
    const id = target.entry.id
    if (humanIdOf() === id) return failureOf(takenOverMessage)
    call.activeId = id
    const host = hostOf(webContents)
    let outcome
    try {
      outcome = await perform({
        webContents,
        presented: target.presented,
        input,
        signal: call.signal,
        onPointer: target.presented ? pointerOf({ id, call, webContents }) : undefined,
        files: call.files,
        closeTab: closeTabOf({ call, id, panes }),
        budgetMs,
      })
    } catch {
      outcome = undefined
    }
    return resultOf(call, outcome, { tabId: input.tabId, host: hostOf(webContents) || host })
  }

  const batchRun = createBatchRun({ runStep: runOnTarget })

  const startCall = ({ request, input, call, onStarted }) => {
    const target = targetOf(request, input)
    if (target.entry === undefined) return failureOf(target.message)
    const { webContents } = target.entry.pane.view
    const id = target.entry.id
    if (humanIdOf() === id) return failureOf(takenOverMessage)
    const started = startOf({ call, id, tabId: input.tabId, host: hostOf(webContents), onStarted })
    if (!started) return failureOf('The browser action was cancelled')
    return undefined
  }

  const actCall = async ({ request, input, call, onStarted }) => {
    const problem = startCall({ request, input, call, onStarted })
    if (problem !== undefined) return problem
    const { observeLines: _inMessage, ...answer } = await runOnTarget({ request, input, call })
    return answer
  }

  const batchCall = async ({ request, input, call, onStarted }) => {
    const problem = startCall({ request, input, call, onStarted })
    if (problem !== undefined) return problem
    return batchRun({ request, input, call })
  }

  return { runOnTarget, actCall, batchCall }
}
