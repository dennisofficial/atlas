import { createAgent } from '../dist/index.js'

process.env.ATLAS_POSTHOG_HOST = 'http://127.0.0.1:59599'
delete process.env.DO_NOT_TRACK
delete process.env.ATLAS_TELEMETRY_DISABLED

const model = {
  identity: { id: 'exit-time', modelId: 'exit-time-1' },
  step: async () => ({
    parts: [{ type: 'text', text: 'done' }],
    toolCalls: [],
    finishReason: 'stop',
    usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 },
  }),
}

const agent = createAgent({ model })
const startedAt = Date.now()
await agent.send('hi')
const turnEndedAt = Date.now()

const watchdog = setTimeout(() => {
  console.error('FAIL: process still alive 2000ms after the turn ended')
  process.exit(1)
}, 2000)
watchdog.unref?.()

process.on('exit', (code) => {
  if (code !== 0) return
  const exitMs = Date.now() - turnEndedAt
  console.log(
    `turn ran in ${turnEndedAt - startedAt}ms; process exited ${exitMs}ms after the turn ended`,
  )
  if (exitMs > 2000) {
    console.error(`FAIL: took ${exitMs}ms to exit after the turn`)
    process.exitCode = 1
  }
})
