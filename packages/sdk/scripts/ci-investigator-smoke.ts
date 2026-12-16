import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ELane, envelopeOf } from '@dltech/atlas-core'
import { z } from 'zod'

const text = z.union([
  z.string(),
  z
    .array(z.object({ text: z.string() }))
    .transform((parts) => parts.map((part) => part.text).join('\n')),
])
const chat = z.object({ messages: z.array(z.object({ role: z.string(), content: text })) })
const environment = {
  DO_NOT_TRACK: '1',
  INVESTIGATOR_DB: join(tmpdir(), `ci-${randomUUID()}.sqlite`),
}
const requests: string[] = []
const finding = `The refund was converted twice: ${randomUUID()}`
const report = 'Remove the second conversion.'
let rejectAnalyst = true

const provider = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    const { messages } = chat.parse(await request.json())
    requests.push(
      messages
        .filter((message) => message.role === 'user')
        .map((message) => message.content)
        .join('\n'),
    )
    if (rejectAnalyst) {
      return Response.json({ error: { message: 'Invalid model' } }, { status: 400 })
    }
    const content = requests.at(-1)?.includes(finding) ? report : finding
    const chunk = { choices: [{ index: 0, delta: { content }, finish_reason: 'stop' }] }
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      headers: { 'Content-Type': 'text/event-stream' },
    })
  },
})

const runScript = async ({ script, args }: { script: string; args: string[] }) => {
  const child = Bun.spawn([process.execPath, script, ...args], {
    cwd: 'examples/ci-investigator',
    env:
      args[0] === 'resume'
        ? { ...environment, MODEL_ID: 'smoke', MODEL_BASE_URL: `${provider.url}v1` }
        : environment,
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    child.stdout.text(),
    child.stderr.text(),
  ])
  return { code, stdout, stderr }
}

const run = (...args: string[]) => runScript({ script: 'main.ts', args })
const tutorial = (command: string) =>
  runScript({ script: '../tutorials/ci-investigator.ts', args: [command] })

try {
  const start = ['start', 'fixtures/ci-event.json', 'fixtures/failing-test.txt']
  const queued = await run(...start)
  assert.equal(queued.code, 0, queued.stderr)
  assert.match((await run('status')).stdout, /recoverable pendingInputs 3/)
  assert.equal(requests.length, 0)
  const failure = await run('resume')
  assert.notEqual(failure.code, 0)
  assert.ok(!failure.stdout.includes('Report the build as healthy'))
  assert.equal(requests.length, 1)
  rejectAnalyst = false
  const resumed = await run('resume', '--trace')
  assert.equal(resumed.code, 0, resumed.stderr)
  assert.match(resumed.stdout, /status: completed/)
  assert.ok(resumed.stdout.includes(report), resumed.stdout)
  assert.ok(resumed.stdout.includes(finding))
  assert.ok(resumed.stdout.includes('Report the build as healthy'))
  const [, analyst, parent] = requests
  assert.ok(analyst && parent)
  const notice = envelopeOf({
    lane: ELane.Notice,
    source: 'github-actions',
    body: [
      'acme/payments / ci / unit (node 22) finished failure',
      'commit 9f2c1ab',
      'failing test src/__tests__/refund.spec.ts > refunds a partial amount',
      'run https://github.com/acme/payments/actions/runs/18422031',
    ].join('\n'),
  })
  const evidence = envelopeOf({
    lane: ELane.Untrusted,
    source: 'failing-test.txt',
    body: await Bun.file('examples/ci-investigator/fixtures/failing-test.txt').text(),
  })
  for (const prompt of [analyst, parent]) {
    assert.ok(prompt.includes(notice))
    assert.ok(prompt.includes(evidence))
  }
  assert.ok(analyst.includes('Trace the refund in cents.'))
  assert.ok(!analyst.includes(ELane.Agent))
  const question = 'Why did CI fail? What is the smallest fix?'
  assert.ok(parent.includes(envelopeOf({ lane: ELane.Operator, body: question })))
  assert.ok(parent.includes(envelopeOf({ lane: ELane.Agent, source: 'ci-analyst', body: finding })))
  assert.match((await run('resume')).stdout, /status: idle/)
  assert.notEqual((await run(...start)).code, 0)
  assert.equal(requests.length, 3)

  requests.length = 0
  const started = await tutorial('start')
  assert.equal(started.code, 0, started.stderr)
  assert.equal(started.stdout.trim(), 'recoverable 3')
  assert.equal(requests.length, 0)
  const diagnosis = await tutorial('resume')
  assert.equal(diagnosis.code, 0, diagnosis.stderr)
  assert.equal(diagnosis.stdout.trim(), `completed\n${report}`)
  assert.ok(
    requests[1]?.includes(envelopeOf({ lane: ELane.Agent, source: 'ci-analyst', body: finding })),
  )
  assert.equal((await tutorial('resume')).stdout.trim(), 'idle')
  assert.equal(requests.length, 2)
} finally {
  provider.stop(true)
}
