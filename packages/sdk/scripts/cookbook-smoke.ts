import { strict as assert } from 'node:assert'
import { mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'

const requests: string[] = []
const replies: object[] = []

function text(content: string) {
  return { delta: { content }, finish_reason: 'stop' }
}

function call({ name, input }: { name: string; input: object }) {
  const invocation = {
    index: 0,
    type: 'function',
    id: `call_${name}`,
    function: { name, arguments: JSON.stringify(input) },
  }
  return { delta: { tool_calls: [invocation] }, finish_reason: 'tool_calls' }
}

const provider = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    requests.push(await request.text())
    const reply = replies.shift()
    if (!reply) return Response.json({ error: { message: 'Unexpected call' } }, { status: 400 })
    const chunk = { choices: [{ index: 0, ...reply }] }
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      headers: { 'Content-Type': 'text/event-stream' },
    })
  },
})

function cookbook(path: string) {
  const entry = resolve('examples', `${path}.ts`)
  const cwd = mkdtempSync(join(process.cwd(), 'run-'))
  return async ({
    input,
    args = [],
    responses = [],
    exit = 0,
  }: {
    input?: string
    args?: string[]
    responses?: object[]
    exit?: number
  }) => {
    requests.length = 0
    replies.push(...responses)
    const child = Bun.spawn([process.execPath, entry, ...args], {
      cwd,
      env: { DO_NOT_TRACK: '1', MODEL_ID: 'smoke', MODEL_BASE_URL: `${provider.url}v1` },
      stdin: input ? new Blob([input]) : 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const [code, output, errors] = await Promise.all([
      child.exited,
      child.stdout.text(),
      child.stderr.text(),
    ])
    const context = `${path} ${args.join(' ')}\n${output}\n${errors}`
    assert.equal(code, exit, context)
    assert.equal(requests.length, responses.length, context)
    return output
  }
}

async function subscriptions(path: string) {
  const run = cookbook(path)
  const output = await run({
    responses: [
      call({
        name: 'subscription',
        input: { action: 'subscribe', provider: 'alerts', target: 'alerts' },
      }),
      text('Watching.'),
      text('Deployed.'),
      text('Recovered.'),
      text('Watch ended.'),
    ],
  })
  assert.match(requests[2] ?? '', /deploy finished: api@3\.4\.0/)
  assert.match(requests[3] ?? '', /error rate back under 1%/)
  assert.match(requests[4] ?? '', /the alert bus closed/)
  assert.match(output, /Watch ended\.[\s\S]*listeners left: 0/)
  const skipped = await run({ responses: [text('No watch.')] })
  assert.match(skipped, /listeners left: 0/)
}

async function mcp(path: string) {
  const output = await cookbook(path)({
    responses: [
      call({ name: 'tool_search', input: { query: 'order_status' } }),
      call({ name: 'mcp__orders__order_status', input: { orderNumber: '1042' } }),
      text('Shipped.'),
    ],
  })
  assert.match(requests[2] ?? '', /JD014600003128445/)
  assert.match(output, /called mcp__orders__order_status/)
}

async function web(path: string) {
  await cookbook(path)({
    responses: [
      call({ name: 'web_search', input: { query: 'Bun releases' } }),
      text('Please provide a URL.'),
    ],
  })
  assert.match(requests[1] ?? '', /no Jina key/)
}

async function workspaceFiles(path: string) {
  const output = await cookbook(path)({
    responses: [
      call({ name: 'skill', input: { name: 'release', arguments: '3.4.0' } }),
      call({ name: 'read', input: { path: '/workspace/apps/web/src/page.ts' } }),
      text('Release checklist loaded.'),
    ],
  })
  assert.match(output, /context instructions \/workspace\/AGENTS\.md/)
  assert.match(output, /context nested-instructions \/workspace\/apps\/web\/AGENTS\.md/)
  assert.match(output, /export const releasePage = true/)
  assert.match(requests[0] ?? '', /release: Prepare a release for the current repository/)
  assert.match(requests[1] ?? '', /Run the release checklist for 3\.4\.0\./)
  assert.match(requests[2] ?? '', /The web app reads the release version/)
}

async function chat(path: string) {
  const run = cookbook(path)
  const output = await run({
    input: 'Plan three days in Rome.\nMake the last day a day trip.\nquit\n',
    responses: [text('Visit the Colosseum.'), text('Take a train to Tivoli.')],
  })
  assert.equal(output.match(/Colosseum/g)?.length, 1)
  assert.equal(output.match(/Tivoli/g)?.length, 1)
  assert.match(requests[1] ?? '', /Colosseum/)
}

async function triage(path: string) {
  const run = cookbook(path)
  const answer = {
    category: 'billing',
    priority: 'normal',
    confidence: 0.92,
    summary: 'Duplicate charge',
    reply: 'We will check the payment.',
  }
  assert.match(
    await run({ responses: [call({ name: 'final_answer', input: answer })] }),
    /billing-team/,
  )
  assert.match(
    await run({
      responses: [text('Not JSON'), text('Still not JSON'), text('No'), text('Never')],
      exit: 2,
    }),
    /needs-review/,
  )
}

async function lookup(path: string) {
  const run = cookbook(path)
  const output = await run({
    args: ['cus_8812', 'Where is my order 1042?'],
    responses: [call({ name: 'order_lookup', input: { orderNumber: '1042' } }), text('Shipped.')],
  })
  assert.match(output, /JD014600003128445/)
  assert.match(requests[1] ?? '', /JD014600003128445/)
  const missing = await run({
    args: ['cus_9001', 'Where is order 1043?'],
    responses: [
      call({ name: 'order_lookup', input: { orderNumber: '1043' } }),
      text('Check the order number.'),
    ],
  })
  assert.match(missing, /No order 1043 on this account/)
}

async function digest(path: string) {
  const run = cookbook(path)
  const answer = {
    headline: 'New offline cache',
    highlights: ['Cache hits'],
    breaking: ['Upgrade Node'],
  }
  const first = await run({ args: ['queue', '2026-W51'] })
  assert.match(first, /Inbox ID: 1[\s\S]*Inbox ID: 2/)
  assert.equal(await run({ args: ['queue', '2026-W51'] }), first)
  assert.match(await run({ args: ['status', '2026-W51'] }), /recoverable 2/)
  const finished = call({ name: 'final_answer', input: answer })
  await run({ args: ['digest', '2026-W51'], responses: [finished] })
  assert.match(await run({ args: ['show', '2026-W51'] }), /New offline cache/)
  await run({ args: ['queue', '2026-W52', 'acme-3.5.0'] })
  const swept = await run({ args: ['sweep'], responses: [finished] })
  assert.match(swept, /release-2026-W52 New offline cache/)
}

async function refund(path: string) {
  const run = cookbook(path)
  const input = { orderId: 'ord_501', cents: 4200, reason: 'Duplicate payment' }
  const proposal = await run({
    args: ['start', input.orderId],
    responses: [call({ name: 'refund', input })],
  })
  assert.match(proposal, /call_refund/)
  assert.match(proposal, /4200/)
  assert.doesNotMatch(await run({ args: ['ledger'] }), /ord_501/)
  await run({ args: ['approve', input.orderId, 'call_refund'], responses: [text('Done.')] })
  assert.match(await run({ args: ['ledger'] }), /ord_501/)

  const second = { ...input, orderId: 'ord_503', cents: 8900 }
  await run({
    args: ['start', second.orderId],
    responses: [call({ name: 'refund', input: second })],
  })
  await run({ args: ['deny', second.orderId, 'call_refund'], responses: [text('Declined.')] })
  assert.doesNotMatch(await run({ args: ['ledger'] }), /ord_503/)
}

async function review(path: string) {
  const run = cookbook(path)
  const output = await run({
    responses: [
      call({ name: 'verify_claim', input: { claim: 'The export command is 10 times faster.' } }),
      text('UNSUPPORTED\nnone'),
      text('Remove the speed claim.'),
    ],
  })
  assert.match(output, /checked UNSUPPORTED/)
  assert.match(requests[1] ?? '', /one file per table/)
  assert.match(requests[2] ?? '', /UNSUPPORTED/)
}

async function webChat(path: string) {
  const run = cookbook('web-chat-smoke')
  const seats = (...days: number[]) => ({
    delta: {
      tool_calls: days.map((day, index) => ({
        index,
        type: 'function',
        id: `seat_${day}`,
        function: {
          name: 'reserve_train',
          arguments: JSON.stringify({ from: 'Rome', to: 'Tivoli', day }),
        },
      })),
    },
    finish_reason: 'tool_calls',
  })
  await run({
    args: [resolve('examples', path, 'app/api/chat/route.ts')],
    responses: [
      text('Visit the Colosseum.'),
      seats(3, 5),
      text('Seat held.'),
      seats(4, 6),
      text('Seat held again.'),
      text('Separate chat.'),
    ],
  })
  assert.equal(requests[1]?.match(/Colosseum/g)?.length, 1)
  assert.match(requests[2] ?? '', /Demo seat held: Rome to Tivoli on day 3/)
  assert.match(requests[3] ?? '', /Seat held\./)
  assert.match(requests[4] ?? '', /Demo seat held: Rome to Tivoli on day 4/)
  assert.doesNotMatch(requests[5] ?? '', /Colosseum|Rome/)
}

async function approvalAdapter() {
  const run = cookbook('ai-sdk')
  const proposal = call({ name: 'reserve', input: { destination: 'Rome' } })
  const denied = await run({ responses: [proposal, text('Not reserved.')] })
  assert.match(denied, /Not reserved\./)
  assert.match(requests[1] ?? '', /approval for this call was denied/)
  assert.doesNotMatch(requests[1] ?? '', /Demo reservation for Rome/)
  const allowed = await run({ args: ['--approve'], responses: [proposal, text('All set.')] })
  assert.match(allowed, /All set\./)
  assert.match(requests[1] ?? '', /Demo reservation for Rome/)
}

try {
  await approvalAdapter()
  for (const prefix of ['tutorials/', '']) {
    await subscriptions(`${prefix}subscription-adapter`)
    await workspaceFiles(`${prefix}workspace-files`)
    await mcp(`${prefix}mcp`)
    await web(`${prefix}web`)
    await chat(`${prefix}streaming-chat`)
    await webChat(`${prefix}web-chat`)
    await triage(`${prefix}ticket-triage`)
    await lookup(`${prefix}order-lookup`)
    await digest(`${prefix}background-job`)
    await refund(`${prefix}approve-refund`)
    await review(`${prefix}delegate-review`)
  }
} finally {
  provider.stop(true)
}
