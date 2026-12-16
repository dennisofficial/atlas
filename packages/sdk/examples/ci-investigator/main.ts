import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'

import { sqliteRuntime } from '@byatlas/agent-sdk'

import { createInvestigator, readCiEvent } from './investigation.js'
import { chatModel, readModelEnv, traceLanes } from './model.js'

const [command, ...args] = process.argv.slice(2)
const threadId = process.env.THREAD_ID ?? 'ci-investigator'
const dbPath = process.env.INVESTIGATOR_DB ?? './ci-investigator.sqlite'
const runtime = sqliteRuntime(dbPath)
const investigator = createInvestigator({
  runtime,
  threadId,
  model: () => {
    const model = chatModel(readModelEnv(process.env))
    return args.includes('--trace') ? traceLanes(model) : model
  },
})

const run = async (): Promise<void> => {
  if (command === 'start') {
    const [eventPath, logPath, question = 'Why did CI fail? What is the smallest fix?'] = args
    if (!eventPath || !logPath) throw new Error('Use start <event.json> <failing-test.txt>')
    const event = await readCiEvent(eventPath)
    const log = await readFile(logPath, 'utf8')
    const ids = await investigator.request({ question, event, log, logSource: basename(logPath) })
    console.log(`Queued ${ids.length} inputs on ${threadId}; inbox IDs: ${ids.join(', ')}`)
    return
  }
  if (command === 'status') {
    const state = await runtime.status(threadId)
    console.log(state.status, 'pendingInputs', state.pendingInputs)
    return
  }
  if (command === 'resume') {
    const result = await investigator.resume()
    console.log('status:', result.status)
    if (result.status === 'idle') return
    if (result.status === 'failed') throw new Error(result.message)
    if (result.status !== 'completed' || !result.text)
      throw new Error('No report. Check the model.')
    console.log(result.text)
    return
  }
  throw new Error('Use start <event.json> <failing-test.txt>, status or resume')
}

try {
  await run()
} finally {
  await runtime.close()
}
