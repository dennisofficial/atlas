const headOf = (message) => {
  const first = message.split('\n')[0]
  return first === undefined ? message : first
}

const tailOf = (message) => message.split('\n').slice(1)

const numberedOf = (lines) => lines.map((line, index) => `${index + 1}. ${line}`)

export const createBatchRun =
  ({ runStep }) =>
  async ({ request, input, call }) => {
    const steps = Array.isArray(input.steps) ? input.steps : []
    const done = []
    let last
    for (const [index, step] of steps.entries()) {
      if (call.signal.aborted === true)
        return { ok: false, message: call.reason ?? 'The browser action was cancelled' }
      const result = await runStep({
        request: { ...request, input },
        input: { tabId: input.tabId, ...step },
        call,
      })
      if (result.ok !== true) {
        const lines = [...numberedOf(done), `Step ${index + 1} failed: ${result.message}`]
        return { ok: false, message: lines.join('\n'), tabId: result.tabId, host: result.host }
      }
      last = result
      done.push(headOf(result.message))
    }
    if (last === undefined) return { ok: false, message: 'Supply at least one step to run' }
    return {
      ok: true,
      message: [...numberedOf(done), ...tailOf(last.message)].join('\n'),
      tabId: last.tabId,
      host: last.host,
    }
  }
