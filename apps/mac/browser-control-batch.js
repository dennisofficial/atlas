export const BATCH_BUDGET_MS = 50_000

const headOf = (message) => {
  const first = message.split('\n')[0]
  return first === undefined ? message : first
}

const tailOf = (message) => message.split('\n').slice(1)

const READ_ACTIONS = new Set(['snapshot', 'inspect', 'read', 'eval', 'tabs', 'console', 'network'])

const numberedOf = (entries) =>
  entries.flatMap((entry, index) => [
    `${index + 1}. ${entry.head}`,
    ...entry.body,
    ...entry.observe,
  ])

const observeOf = (result) => (Array.isArray(result.observeLines) ? result.observeLines : [])

const failedOf = ({ done, index, message }) => ({
  ok: false,
  message: [...numberedOf(done), `Step ${index + 1} failed: ${message}`].join('\n'),
})

const outOfTimeOf = ({ done, index }) => ({
  ok: false,
  message: [...numberedOf(done), `Step ${index + 1} not run: the batch ran out of time.`].join(
    '\n',
  ),
})

export const createBatchRun =
  ({ runStep, budgetMs = BATCH_BUDGET_MS, now = () => Date.now() }) =>
  async ({ request, input, call }) => {
    const steps = Array.isArray(input.steps) ? input.steps : []
    const done = []
    const deadline = now() + budgetMs
    let last
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      call.controller?.abort()
    }, budgetMs)
    timer.unref?.()
    try {
      for (const [index, step] of steps.entries()) {
        if (timedOut === true || deadline - now() <= 0) return outOfTimeOf({ done, index })
        if (call.signal.aborted === true)
          return { ok: false, message: call.reason ?? 'The browser action was cancelled' }
        const remaining = deadline - now()
        const result = await runStep({
          request: { ...request, input },
          input: { tabId: input.tabId, ...step },
          call,
          budgetMs: remaining,
        })
        if (result.ok !== true) {
          if (timedOut === true) return outOfTimeOf({ done, index })
          return {
            ...failedOf({ done, index, message: result.message }),
            tabId: result.tabId,
            host: result.host,
          }
        }
        last = result
        const isLast = steps.length === index + 1
        done.push({
          head: headOf(result.message),
          body: !isLast && READ_ACTIONS.has(step?.action) ? tailOf(result.message) : [],
          observe: isLast ? [] : observeOf(result),
        })
      }
    } finally {
      clearTimeout(timer)
    }
    if (last === undefined) return { ok: false, message: 'Supply at least one step to run' }
    return {
      ok: true,
      message: [...numberedOf(done), ...tailOf(last.message)].join('\n'),
      tabId: last.tabId,
      host: last.host,
    }
  }
