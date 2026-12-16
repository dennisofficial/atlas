import { strict as assert } from 'node:assert'

const route = process.argv[2]
assert.ok(route)
const { POST }: { POST: (request: Request) => Promise<Response> } = await import(route)

function send(body: object) {
  return POST(
    new Request('http://localhost/api/chat', { method: 'POST', body: JSON.stringify(body) }),
  )
}

async function ask({ id, text }: { id: string; text: string }) {
  const message = { id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text }] }
  const response = await send({ id, message })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/)
  const events = await response.text()
  assert.match(events, /"type":"text-delta"/)
  assert.doesNotMatch(events, /"type":"error"/)
  return events
}

assert.equal((await send({ id: 'trip' })).status, 400)
assert.match(await ask({ id: 'trip', text: 'Plan three days in Rome.' }), /Colosseum/)
assert.match(await ask({ id: 'trip', text: 'Make the last day a day trip.' }), /Tivoli/)
assert.match(await ask({ id: 'other', text: 'Hello there.' }), /Separate chat/)
