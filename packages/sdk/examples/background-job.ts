import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  createAgent,
  ELane,
  RuntimeBusyError,
  SdkOutputError,
  sqliteRuntime,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const week = process.argv[3] ?? '2026-W51'
const delivery = process.argv[4] ?? 'acme-3.4.0'
const runtime = sqliteRuntime('./digests.sqlite')

const provider = createOpenAICompatible({
  name: 'digest',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})

const Digest = z.object({
  headline: z.string(),
  highlights: z.array(z.string()).max(5),
  breaking: z.array(z.string()),
})

const openDigest = (threadId = `release-${week}`) =>
  createAgent({
    model: provider.chatModel(process.env.MODEL_ID ?? 'qwen3'),
    runtime,
    threadId,
    systemPrompt: [
      'Write the weekly digest for developers who use this project.',
      'Summarize only the change notes in this thread. Do not invent a change.',
      'Move removals, migrations and upgrade steps into breaking.',
    ].join('\n'),
    output: Digest,
    timeoutMs: 90_000,
  })

const changelog = [
  '### Added',
  '- Offline cache for `acme install`, reused for 24 hours.',
  '### Changed',
  '- `acme login` now remembers the last account.',
  '- Node 18 is no longer supported. Upgrade to Node 20 or later.',
  '### Fixed',
  '- `acme publish` no longer uploads a draft twice.',
].join('\n')

const notes = [
  {
    key: 'release',
    lane: ELane.Notice,
    from: 'acme/releases',
    text: 'acme/cli 3.4.0 released on 2026-12-18',
  },
  { key: 'changelog', lane: ELane.Untrusted, from: 'CHANGELOG.md', text: changelog },
] as const

const printDigest = (digest: z.infer<typeof Digest>) => {
  console.log(digest.headline)
  for (const item of digest.highlights) console.log('-', item)
  for (const item of digest.breaking) console.log('Breaking:', item)
}

async function queue() {
  const agent = openDigest()
  for (const { key, ...note } of notes) {
    console.log('Inbox ID:', await agent.enqueue(note, { idempotencyKey: `${delivery}:${key}` }))
  }
  console.log('Status:', await agent.status())
}

async function digest() {
  const agent = openDigest()
  try {
    const result = await agent.resume()
    if (result.status === 'failed') throw new Error(result.message)
    if (result.status === 'idle') {
      console.log('No queued notes for', week)
      return
    }
    if (result.status !== 'completed') throw new Error(`Stopped: ${result.status}`)
    if (result.output === undefined) throw new Error('The turn completed without a digest')
    printDigest(result.output)
  } catch (error) {
    if (error instanceof RuntimeBusyError) throw new Error(`Retry ${week} after its lease expires`)
    throw error
  }
}

async function recover(threadId: string) {
  const agent = openDigest(threadId)
  try {
    const result = await agent.resume()
    if (result.status !== 'completed' && result.status !== 'idle') {
      console.warn(threadId, result.status, result.stopReason)
      return
    }
    const stored = await runtime.readOutput({ threadId, output: Digest })
    console.log(threadId, stored?.headline ?? 'no validated digest')
  } catch (error) {
    if (error instanceof RuntimeBusyError) return
    if (error instanceof SdkOutputError) {
      console.warn(threadId, 'reply failed validation')
      return
    }
    throw error
  }
}

async function sweep() {
  let after: string | undefined
  for (;;) {
    const page = await runtime.discover({ limit: 2, after })
    for (const { threadId } of page.threads) await recover(threadId)
    if (page.next === undefined) break
    after = page.next
  }
}

async function status() {
  const agent = openDigest()
  const state = await agent.status()
  console.log(state.status, state.pendingInputs)
}

async function show() {
  const stored = await runtime.readOutput({ threadId: `release-${week}`, output: Digest })
  if (stored === undefined) throw new Error(`No digest for ${week} yet`)
  printDigest(stored)
}

async function correct() {
  const agent = openDigest()
  await agent.enqueue('Use the previous change notes. Reply with the JSON digest only.')
  const result = await agent.resume()
  if (result.status !== 'completed' || result.output === undefined) {
    throw new Error(`Correction stopped: ${result.status}`)
  }
  printDigest(result.output)
}

async function run() {
  const command = process.argv[2]
  if (command === 'queue') return queue()
  if (command === 'digest') return digest()
  if (command === 'sweep') return sweep()
  if (command === 'status') return status()
  if (command === 'show') return show()
  if (command === 'correct') return correct()
  throw new Error('Use queue, digest, sweep, status, show or correct')
}

try {
  await run()
} finally {
  await runtime.close()
}
