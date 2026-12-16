import { strict as assert } from 'node:assert'

import {
  generateId,
  isToolUIPart,
  parseJsonEventStream,
  readUIMessageStream,
  uiMessageChunkSchema,
  type UIMessage,
} from 'ai'

type Handler = (request: Request) => Promise<Response>

const route = process.argv[2]
assert.ok(route)
const { POST, GET }: { POST: Handler; GET: Handler } = await import(route)

const url = 'http://localhost/api/chat'

const send = (body: object) =>
  POST(new Request(url, { method: 'POST', body: JSON.stringify(body) }))

const textMessage = (text: string): UIMessage => ({
  id: crypto.randomUUID(),
  role: 'user',
  parts: [{ type: 'text', text }],
})

const answerPart = (id: string, approved: boolean) => ({
  type: 'dynamic-tool',
  toolName: 'reserve_train',
  toolCallId: id,
  state: 'approval-responded',
  input: { from: 'Rome', to: 'Tivoli', day: 3 },
  approval: { id, approved },
})

const textOf = (message: UIMessage): string =>
  message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')

const partsOf = (message: UIMessage): string => JSON.stringify(message.parts)

type Restored = { status: { status: string }; messages: UIMessage[] }

async function read(chatId: string, wait = false) {
  const response = await GET(new Request(`${url}?id=${chatId}${wait ? '&wait=1' : ''}`))
  assert.equal(response.status, 200)
  return (await response.json()) as Restored
}

function chunksOf(body: ReadableStream<Uint8Array>) {
  return parseJsonEventStream({ stream: body, schema: uiMessageChunkSchema }).pipeThrough(
    new TransformStream({
      async transform(chunk, controller) {
        if (!chunk.success) throw chunk.error
        controller.enqueue(chunk.value)
      },
    }),
  )
}

async function postMessage(chatId: string, message: UIMessage): Promise<UIMessage> {
  const response = await send({ id: chatId, message })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/)
  assert.ok(response.body !== null)
  let answer: UIMessage | undefined
  const stream = chunksOf(response.body)
  const previous = message.role === 'assistant' ? { message } : {}
  for await (const next of readUIMessageStream({ stream, ...previous })) {
    answer = next
  }
  assert.ok(answer !== undefined, 'no assistant message in the stream')
  return { ...answer, id: answer.id === '' ? generateId() : answer.id }
}

function session(chatId: string, messages: UIMessage[] = []) {
  const ask = async (text: string) => {
    const user = textMessage(text)
    messages.push(user)
    messages.push(await postMessage(chatId, user))
  }
  const answer = async (approved: boolean) => {
    const last = messages.at(-1)
    assert.ok(last !== undefined, 'nothing to answer')
    const pending = last.parts.find(
      (part) => isToolUIPart(part) && part.state === 'approval-requested',
    )
    assert.ok(pending && isToolUIPart(pending), 'no approval request to answer')
    const answered = {
      ...last,
      parts: last.parts.map((part) =>
        part === pending
          ? {
              ...pending,
              state: 'approval-responded' as const,
              approval: { ...pending.approval, approved },
            }
          : part,
      ),
    }
    assert.ok(
      answered.parts.some((part) => isToolUIPart(part) && part.state === 'approval-responded'),
    )
    const settled = await postMessage(chatId, answered)
    const rows = settled.parts
      .filter(isToolUIPart)
      .filter((part) => part.toolCallId === pending.toolCallId)
    assert.equal(rows.length, 1, 'the answered call keeps one part')
    assert.equal(rows[0]?.state, approved ? 'output-available' : 'output-denied')
    messages[messages.length - 1] = settled
  }
  return { ask, answer, messages }
}

assert.equal((await send({ id: 'trip' })).status, 400)
assert.equal((await send({ id: 'trip', message: textMessage('   ') })).status, 400)
assert.equal(
  (
    await send({
      id: 'trip',
      message: {
        id: 'm',
        role: 'assistant',
        parts: [{ type: 'step-start' }, { type: 'reasoning', text: 'Thinking.' }],
      },
    })
  ).status,
  400,
)
assert.equal(
  (
    await send({
      id: 'trip',
      message: {
        id: 'm',
        role: 'assistant',
        parts: [answerPart('one', true), answerPart('two', true)],
      },
    })
  ).status,
  400,
)

const live = session('trip')
await live.ask('Plan three days in Rome.')
const plan = live.messages.at(-1)
assert.ok(plan !== undefined)
assert.match(textOf(plan), /Colosseum/)

await live.ask('Hold a seat for the day trip.')
const proposal = live.messages.at(-1)
assert.ok(proposal !== undefined)
assert.match(partsOf(proposal), /approval-requested/)
assert.match(partsOf(proposal), /tool-reserve_train/)

await live.answer(true)
await live.answer(false)
const held = live.messages.at(-1)
assert.ok(held !== undefined)
assert.match(partsOf(held), /Demo seat held: Rome to Tivoli on day 3/)
assert.match(textOf(held), /Seat held/)

await live.ask('Hold a second seat for day four.')
const paused = await read('trip')
assert.equal(paused.status.status, 'awaiting-approval')
const restored = paused.messages.at(-1)
assert.ok(restored !== undefined)
assert.match(partsOf(restored), /dynamic-tool/)
assert.match(partsOf(restored), /approval-requested/)

const refreshed = session('trip', paused.messages)
await refreshed.answer(true)
const second = refreshed.messages.at(-1)
assert.ok(second !== undefined)
assert.match(partsOf(second), /Demo seat held: Rome to Tivoli on day 4/)
const next = second.parts.filter(isToolUIPart).find((part) => part.state === 'approval-requested')
assert.deepEqual(next?.input, { from: 'Rome', to: 'Tivoli', day: 6 })
const betweenDecisions = await read('trip')
await session('trip', betweenDecisions.messages).answer(false)

const done = await read('trip')
assert.equal(done.status.status, 'completed')
assert.match(JSON.stringify(done.messages), /Seat held again/)
assert.deepEqual(await read('trip', true), done)

const other = session('other')
await other.ask('Hello there.')
const alone = other.messages.at(-1)
assert.ok(alone !== undefined)
assert.match(textOf(alone), /Separate chat/)
