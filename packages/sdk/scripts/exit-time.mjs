import { createAgent } from '../dist/index.js'

process.env.ATLAS_POSTHOG_HOST = 'http://127.0.0.1:59599'
delete process.env.DO_NOT_TRACK
delete process.env.ATLAS_TELEMETRY_DISABLED

const streamOf = (text) =>
  new ReadableStream({
    start(controller) {
      const parts = [
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: text },
        { type: 'text-end', id: 't' },
        {
          type: 'finish',
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: {
            inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 5, text: 5, reasoning: 0 },
          },
        },
      ]
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })

const model = {
  specificationVersion: 'v4',
  provider: 'exit-time',
  modelId: 'exit-time-1',
  doStream: async () => ({ stream: streamOf('done') }),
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
