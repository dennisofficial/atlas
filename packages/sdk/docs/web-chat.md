# Cookbook: build a web chatbot that survives a reload

Ask for three days in Rome. Reload in the middle of the reply. The saved conversation appears immediately. The server keeps working and the page shows the full reply when it finishes. Then ask to hold a train seat, reload before you decide, and approve it from the restored page. The seat is held once.

Build a Next.js trip planner with [Vercel AI SDK UI](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot). `useChat` draws the messages. An Atlas agent keeps the thread in SQLite. `GET /api/chat` turns the saved thread back into UI messages at once, and a second `GET` with `?wait=1` is held open until a running turn settles, so a reload paints immediately and never polls.

You need Bun to install packages, Node.js 24 to run Next.js and an OpenAI-compatible model that streams chat completions and supports tool calls. This is a local, single-user app. It needs no Atlas Cloud account.

## 1. Set up the App Router

Start in an empty directory. Create each file named above a code block. When a filename repeats, append the block to that file.

```sh
bun add next@16 react@19 react-dom@19
bun add @byatlas/agent-sdk ai@7 @ai-sdk/react@4 @ai-sdk/openai-compatible zod@4
bun add -d typescript@5 @types/node@24 @types/react@19 @types/react-dom@19
mkdir -p app/api/chat/control
```

The SDK selects a SQLite driver at runtime. Let Node load the SDK directly instead of asking Next.js to bundle the driver.

`next.config.ts`

```ts
export default {
  serverExternalPackages: ['@byatlas/agent-sdk'],
}
```

`app/layout.tsx`

```tsx
import type { ReactNode } from 'react'

export const metadata = { title: 'Trip planner' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ font: '1rem/1.5 system-ui', color: '#343434' }}>{children}</body>
    </html>
  )
}
```

## 2. Pick one chat id per tab

Atlas keeps one conversation per `threadId`. Pick the ID once per tab, save it in `sessionStorage`, and reuse it after a reload. A fresh tab gets its own ID. A duplicated tab can start with a copy of the original tab’s storage. The server render cannot read `sessionStorage`, so the page reads it in an effect and mounts the chat only once it has an ID.

The transport sends `{ id, message }`, not the whole transcript. Atlas already stored the earlier messages under that ID, so the server needs only the newest one: a question, or an answer to a tool proposal.

`app/page.tsx`

```tsx
'use client'

import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, isToolUIPart, type UIMessage } from 'ai'
import { useCallback, useEffect, useRef, useState, type SubmitEvent } from 'react'

import { Message } from './message'

type ThreadStatus = { status: string; pendingInputs: number }
type RestoredChat = { messages: UIMessage[]; status: ThreadStatus }

const transport = new DefaultChatTransport({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ id, messages }) => ({
    body: { id, message: messages.at(-1) },
  }),
})

const sessionKey = 'trip-planner-chat'

const workingStates = new Set(['running', 'stopping', 'recoverable'])

const statusCopy: Readonly<Record<string, string>> = {
  'awaiting-approval': 'The last turn waits for your decision.',
  cancelled: 'You stopped the last turn.',
  failed: 'The last turn failed. The messages above are saved; send another message.',
  recoverable: 'The last turn did not finish. Resume it to carry on from what was saved.',
}

function stableChatId(): string {
  const saved = sessionStorage.getItem(sessionKey)
  if (saved !== null) return saved
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 12)
  sessionStorage.setItem(sessionKey, id)
  return id
}

async function chatRequest(path: string, init?: RequestInit): Promise<RestoredChat> {
  const response = await fetch(path, init)
  if (!response.ok) throw new Error(await response.text())
  return (await response.json()) as RestoredChat
}

const chatUrl = (args: { chatId: string; wait?: boolean }) =>
  `/api/chat?id=${encodeURIComponent(args.chatId)}${args.wait === true ? '&wait=1' : ''}`

const controlChat = (args: { chatId: string; action: 'stop' | 'resume' }) =>
  chatRequest('/api/chat/control', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: args.chatId, action: args.action }),
  })

const reasonOf = (failure: unknown, fallback: string) =>
  failure instanceof Error && failure.message !== '' ? failure.message : fallback
```

`chatRequest` keeps the server's own words when a request fails, so a `409` or a bad model server reaches the page instead of a generic line.

## 3. Draw the messages

Atlas returns two kinds of tool part. A live turn sends the static `tool-reserve_train` part that the model called. The `GET` route in step 5 sends `dynamic-tool`, because the saved thread names the tool by string. `getToolName` reads both. A part with state `approval-requested` carries the call's `input` and an `approval.id`, which is the only handle an answer needs.

`app/message.tsx`

```tsx
'use client'

import {
  getToolName,
  isToolUIPart,
  type DynamicToolUIPart,
  type ToolUIPart,
  type UIMessage,
} from 'ai'

const toolLine = (part: ToolUIPart | DynamicToolUIPart): string => {
  const name = getToolName(part)
  if (part.state === 'output-available')
    return `${name}: ${typeof part.output === 'string' ? part.output : JSON.stringify(part.output)}`
  if (part.state === 'output-denied') return `${name} was denied.`
  if (part.state === 'output-error') return `${name} failed: ${part.errorText}`
  if (part.state === 'approval-responded') return `${name} has an answer. The planner continues.`
  return `${name} is being prepared…`
}

export function Message({
  message,
  onDecision,
}: {
  message: UIMessage
  onDecision: (args: { approvalId: string; approved: boolean }) => void
}) {
  return (
    <article style={{ marginBottom: '1rem' }}>
      <strong>{message.role === 'user' ? 'You' : 'Planner'}</strong>
      {message.parts.map((part, index) => {
        if (part.type === 'text') {
          return (
            <p key={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {part.text}
            </p>
          )
        }
        if (!isToolUIPart(part)) return null
        if (part.state !== 'approval-requested') {
          return (
            <p key={part.toolCallId} style={{ overflowWrap: 'anywhere' }}>
              {toolLine(part)}
            </p>
          )
        }
        return (
          <section
            key={part.toolCallId}
            style={{ border: '1px solid #cfcfcf', borderRadius: 8, padding: 12 }}
          >
            <p>
              <strong>{getToolName(part)}</strong> waits for your decision.
            </p>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(part.input, null, 2)}
            </pre>
            <button
              type="button"
              onClick={() => onDecision({ approvalId: part.approval.id, approved: true })}
            >
              Approve
            </button>{' '}
            <button
              type="button"
              onClick={() => onDecision({ approvalId: part.approval.id, approved: false })}
            >
              Deny
            </button>
          </section>
        )
      })}
    </article>
  )
}
```

## 4. Add one action that needs a person

The planner can propose a train seat. A person must approve the proposal before the tool runs. The tool only prints a demo line, so no money moves and no ticket is issued.

Share the model and the database across requests. A new `planner(threadId)` call does not ask the model anything. It builds a handle, and the thread loads when the turn starts.

`app/api/agents.ts`

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent, sqliteRuntime, type Agent } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'local',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})
const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
const database = sqliteRuntime('./chat.sqlite')

const reserveTrain = tool({
  description: 'Hold one demo seat. Nothing is purchased and no card is charged.',
  inputSchema: z.object({
    from: z.string().describe('Departure city'),
    to: z.string().describe('Arrival city'),
    day: z.number().int().min(1).max(7).describe('Itinerary day'),
  }),
  execute: async ({ from, to, day }) => `Demo seat held: ${from} to ${to} on day ${day}.`,
})

export const chatTools = { reserve_train: reserveTrain }

const systemPrompt = [
  'Plan short trips. Keep the destination from earlier messages.',
  'For itineraries, write one short line per day. No XML tags or introduction.',
  'Start with Day 1: followed by the city and one activity.',
  'Only when asked to hold a seat, call reserve_train exactly once. Never repeat the call.',
  'After the reservation settles, report the result in one line.',
].join('\n')

export const planner = (threadId: string): Agent =>
  createAgent({
    model,
    runtime: database,
    threadId,
    tools: chatTools,
    toolApproval: { reserve_train: 'user-approval' },
    systemPrompt,
  })

export type LiveTurn = {
  agent: Agent
  controller: AbortController
  settled: Promise<void>
  finish: () => void
}

const store = globalThis as typeof globalThis & { liveChats?: Map<string, LiveTurn> }
const live = (store.liveChats ??= new Map<string, LiveTurn>())

const liveTurnOf = (agent: Agent): LiveTurn => {
  let markSettled = (): void => {}
  const settled = new Promise<void>((resolve) => {
    markSettled = resolve
  })
  return { agent, controller: new AbortController(), settled, finish: markSettled }
}

export const beginTurn = (threadId: string): LiveTurn | undefined => {
  if (live.has(threadId)) return undefined
  const turn = liveTurnOf(planner(threadId))
  live.set(threadId, turn)
  return turn
}

export const settleTurn = (args: { threadId: string; turn: LiveTurn }): void => {
  if (live.get(args.threadId) !== args.turn) return
  args.turn.finish()
  live.delete(args.threadId)
}

export const ownerTurn = (threadId: string): LiveTurn | undefined => live.get(threadId)

export const threadStatus = (threadId: string) => database.status(threadId)
```

`toolApproval` is a policy, not a result. `'user-approval'` means **ask** and pause the turn. The policy can name one tool, as here, or decide per call with a function.

The `live` map remembers which handle owns a thread in this process. Atlas permits one live owner per thread, so `beginTurn` refuses a second turn while one is owned; a second tab or a double submit gets a `409` instead of a competing turn. The map sits on `globalThis` because Next.js gives each route its own module graph, and a module-level `Map` in a shared import can still be a different instance per route.

Each entry carries a promise that resolves when its turn settles, which the `GET` route waits on. The entry leaves the map when the turn settles, whether it finished, failed, was cancelled or was abandoned by a browser, so there is no timeout to guess at. Step 5 is what guarantees that removal.

## 5. Stream one turn, and reopen the thread

`createAgentUIStreamResponse` converts the Atlas turn into UI message events for `useChat`. Give it the one new message. Do not call `agent.send()` first, or the question is submitted twice.

A real browser message is not just text. `useChat` sends the assistant message that holds the tool call, with a `step-start` part and a tool part whose state is `approval-responded`. Some steps carry text before the call. `normalize` keeps the parts the agent can use, drops everything else, and accepts one answer per request: a turn waits on one call, so a message that answers two of them is refused.

`app/api/chat/route.ts`

```ts
import { asAiSdkAgent, restoreChat } from '@byatlas/agent-sdk'
import { createAgentUIStreamResponse } from 'ai'
import { z } from 'zod'

import { beginTurn, chatTools, ownerTurn, planner, settleTurn } from '../agents'

const chatId = z.string().regex(/^[\w-]{1,64}$/)
const textPart = z.object({ type: z.literal('text'), text: z.string().trim().min(1).max(4000) })
const toolPart = z.object({
  type: z.string().regex(/^(dynamic-tool|tool-[\w-]+)$/),
  toolCallId: z.string().min(1).max(128),
  toolName: z.string().min(1).max(64).optional(),
  state: z.literal('approval-responded'),
  input: z.record(z.string(), z.unknown()).optional(),
  approval: z.object({ id: z.string().min(1).max(128), approved: z.boolean() }),
})

const chatRequest = z.object({
  id: chatId,
  message: z.object({
    id: z.string().min(1).max(128),
    role: z.enum(['user', 'assistant']),
    parts: z.array(z.unknown()).min(1).max(32),
  }),
})

type ChatPart = z.infer<typeof textPart> | z.infer<typeof toolPart>
type ChatMessage = { id: string; role: 'user' | 'assistant'; parts: ChatPart[] }

const drain = async (args: {
  stream: ReadableStream<string>
  settle: () => void
}): Promise<void> => {
  try {
    await args.stream.pipeTo(new WritableStream())
  } finally {
    args.settle()
  }
}

const acceptedPart = (part: unknown): ChatPart | undefined => {
  const tool = toolPart.safeParse(part)
  if (tool.success) return tool.data
  const text = textPart.safeParse(part)
  return text.success ? text.data : undefined
}

const normalize = (message: z.infer<typeof chatRequest>['message']): ChatMessage | undefined => {
  const parts = message.parts.flatMap((part) => {
    const accepted = acceptedPart(part)
    return accepted === undefined ? [] : [accepted]
  })
  if (parts.length === 0) return undefined
  if (parts.filter((part) => part.type !== 'text').length > 1) return undefined
  return { id: message.id, role: message.role, parts }
}

export async function POST(request: Request) {
  const parsed = chatRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response('Expected a chat id and one message.', { status: 400 })

  const message = normalize(parsed.data.message)
  if (message === undefined) {
    return new Response('Expected one answer, or text with no tool answer.', { status: 400 })
  }

  const turn = beginTurn(parsed.data.id)
  if (turn === undefined) return new Response('This chat is already running.', { status: 409 })

  try {
    return await createAgentUIStreamResponse({
      agent: asAiSdkAgent(turn.agent, { tools: chatTools }),
      uiMessages: [message],
      sendReasoning: false,
      abortSignal: turn.controller.signal,
      consumeSseStream: ({ stream }) =>
        drain({ stream, settle: () => settleTurn({ threadId: parsed.data.id, turn }) }),
    })
  } catch {
    settleTurn({ threadId: parsed.data.id, turn })
    return new Response('Expected a valid chat message.', { status: 400 })
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const parsed = chatId.safeParse(params.get('id') ?? '')
  if (!parsed.success) return new Response('Expected a chat id.', { status: 400 })

  if (params.get('wait') === '1') {
    const turn = ownerTurn(parsed.data)
    if (turn !== undefined) await turn.settled
  }

  const chat = await restoreChat({
    agent: planner(parsed.data),
    includeToolInputs: true,
    includeToolResults: true,
  })
  return Response.json(chat)
}
```

The abort signal belongs to the live turn, not to the request. Forwarding `request.signal` would end the Atlas turn when a tab closes, and a reload could not show the rest of the reply. Only the Stop route in step 7 aborts this controller.

`consumeSseStream` reads a second copy of the stream and settles the owner when that copy ends. When the browser disconnects, the response's copy is cancelled and this one keeps pulling, so the turn runs to its end and writes its messages. `drain` releases the thread in a `finally` on completion, abort or error. This route does not need `onEnd`. That callback would also rebuild the assistant message on the server, which only has the decision, not the other tool cards held by the browser. Without the second reader, a disconnect cancels the stream mid-turn and the thread keeps an owner that will never finish.

`GET` returns the saved thread as `RestoredChat`: the thread `status`, UI `messages`, and a `pendingApproval` when a call still waits for a person. `includeToolInputs: true` keeps the route and day visible when a second proposal in the same batch needs approval after a reload. `includeToolResults: true` shows a recorded tool output, which is how a completed reservation still reads after a reload. The default withholds tool results, because a real tool can return data you would not show a customer. Pass `true` for a harmless demo, or a function that returns only the fields to show.

`restoreChat` answers with JSON. When the page wants a chunk stream instead, for example because the same transport also carries a live run from another process, `uiMessageStreamResponse(rows)` sends the saved thread as UI message chunks with the same assistant messages. See [Draw a run](./ui-stream.md).

A reload should not poll, and it should not wait to show anything either. The page asks twice. The first `GET` is a snapshot: it answers at once with the committed messages and the status, which is what a reloaded tab paints. If that status says a turn is still running, the second `GET` with `wait=1` is held until the owner settles and then answers with the rest. That is server push over one connection, not a timer. If no turn is owned, the snapshot already says so and there is no second request. A host with a hard request timeout needs a different channel for the waiter, such as a worker that writes the result and a client that asks again.

The restored status is one of `idle`, `running`, `stopping`, `paused`, `awaiting-approval`, `completed`, `cancelled`, `failed` or `recoverable`. `idle` means nothing has run in this thread. `awaiting-approval` means a call waits for a person. `recoverable` means unfinished work has no live owner, so `resume()` can continue it. Read the status before you show anything about the turn.

## 6. Answer the proposal

A tool part with state `approval-requested` carries `toolCallId`, `input` and `approval.id`. Show the tool name and the exact input. Send **one** answer per call: `addToolApprovalResponse({ id: approval.id, approved })`.

`sendAutomaticallyWhen` sends the decision as soon as the tool part reaches `approval-responded`. A model can propose several calls in one step. Atlas asks about one at a time, so waiting for every call in the step to finish would block the first answer. On the server, `createAgentUIStreamResponse` passes it to the adapter, the adapter finds the pending Atlas call, and Atlas executes the recorded call **once**. The answer is the call ID, not a free-form argument from the browser. Never trust an input posted by the client; the stored input is what runs.

Denial records a refusal without running the tool, and the model continues. Approving can pause again for a second call. The turn ends only when nothing is left to decide. Answering a call that is no longer waiting, for example from a second tab, fails inside the stream with `call … is not awaiting approval`, and the tool does not run twice.

The two words are easy to mix up: `'user-approval'` in the policy means _ask_, and `approved: true` in a response means _run_.

## 7. The page around it

Three flags keep the form honest. `busy` is the stream this tab is watching. `working` is the restored status, which is what a reloaded page has instead of a stream. `inFlight` is narrower: the server owns a turn that this tab is not reading, so the page offers Stop and a manual re-read.

Reading the thread and sending a message can race: a held `GET` may answer after you typed. `epoch` numbers each local change, and `load` throws away a reply that a newer action has outrun.

`app/page.tsx`

```tsx
export default function Page() {
  const [chatId, setChatId] = useState<string>()

  useEffect(() => setChatId(stableChatId()), [])

  return (
    <main style={{ maxWidth: '38rem', margin: '3rem auto', padding: '0 1rem' }}>
      <h1>Trip planner</h1>
      {chatId === undefined ? <p>Opening your chat…</p> : <Chat chatId={chatId} key={chatId} />}
    </main>
  )
}

function Chat({ chatId }: { chatId: string }) {
  const [draft, setDraft] = useState('')
  const [server, setServer] = useState<ThreadStatus>()
  const [notice, setNotice] = useState<string>()
  const [ready, setReady] = useState(false)
  const [control, setControl] = useState<'stop' | 'resume' | 'refresh'>()
  const epoch = useRef(0)

  const { messages, setMessages, sendMessage, addToolApprovalResponse, status, stop, error } =
    useChat({
      id: chatId,
      transport,
      sendAutomaticallyWhen: ({ messages }) =>
        messages
          .at(-1)
          ?.parts.some((part) => isToolUIPart(part) && part.state === 'approval-responded') ??
        false,
    })

  const show = useCallback(
    (chat: RestoredChat) => {
      setMessages(chat.messages)
      setServer(chat.status)
    },
    [setMessages],
  )

  const load = useCallback(async () => {
    const startedAt = epoch.current
    const snapshot = await chatRequest(chatUrl({ chatId }))
    if (epoch.current !== startedAt) return
    show(snapshot)
    if (!workingStates.has(snapshot.status.status)) return
    const settled = await chatRequest(chatUrl({ chatId, wait: true }))
    if (epoch.current === startedAt) show(settled)
  }, [chatId, show])

  useEffect(() => {
    let active = true
    void load()
      .catch((failure: unknown) => {
        if (active) setNotice(reasonOf(failure, 'Could not reopen this chat.'))
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [load])

  const busy = status === 'submitted' || status === 'streaming'
  const working = server !== undefined && workingStates.has(server.status)
  const inFlight = server?.status === 'running' || server?.status === 'stopping'
  const waiting =
    messages
      .at(-1)
      ?.parts.some((part) => isToolUIPart(part) && part.state === 'approval-requested') ?? false
  const blocked = !ready || working || waiting

  function clearServer() {
    epoch.current += 1
    setServer(undefined)
    setNotice(undefined)
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (text === '' || busy || blocked) return
    clearServer()
    setDraft('')
    void sendMessage({ text })
  }

  function handleDecision(args: { approvalId: string; approved: boolean }) {
    clearServer()
    void addToolApprovalResponse({ id: args.approvalId, approved: args.approved })
  }

  async function handleControl(action: 'stop' | 'resume' | 'refresh') {
    setControl(action)
    setNotice(undefined)
    try {
      if (action !== 'refresh') {
        await controlChat({ chatId, action })
        if (action === 'stop' && busy) await stop()
        epoch.current += 1
      }
      await load()
    } catch (failure) {
      setNotice(reasonOf(failure, `Could not ${action} this turn.`))
    } finally {
      setControl(undefined)
    }
  }

  return (
    <>
      {ready && messages.length === 0 && <p>Try “Plan three days in Rome.”</p>}
      {messages.map((message) => (
        <Message key={message.id} message={message} onDecision={handleDecision} />
      ))}
      {busy && <p role="status">{waiting ? 'Waiting for your decision…' : 'Planning…'}</p>}
      {!busy && server !== undefined && statusCopy[server.status] !== undefined && (
        <p role="status">{statusCopy[server.status]}</p>
      )}
      {(error !== undefined || notice !== undefined) && (
        <p role="alert">
          {notice ?? reasonOf(error, 'Could not finish the plan. Is the model server running?')}
        </p>
      )}
      {ready && inFlight && !busy && (
        <button
          type="button"
          disabled={control !== undefined}
          onClick={() => void handleControl('refresh')}
        >
          Read the saved reply again
        </button>
      )}
      {!busy && server?.status === 'recoverable' && (
        <button
          type="button"
          disabled={control !== undefined}
          onClick={() => void handleControl('resume')}
        >
          Resume the last turn
        </button>
      )}
      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
        <input
          aria-label="Message"
          placeholder="Ask the planner"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={4000}
          disabled={blocked}
          style={{ flex: 1, minWidth: 0, padding: 10, font: 'inherit' }}
        />
        {busy || inFlight ? (
          <button
            type="button"
            disabled={control !== undefined}
            onClick={() => void handleControl('stop')}
          >
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!draft.trim() || blocked}>
            Send
          </button>
        )}
      </form>
    </>
  )
}
```

The form accepts nothing until the thread is loaded and settled enough to take a message, so a fast typist cannot start a second turn. Stop shows up for a turn this tab is reading and for one it is not, which is what makes Stop work after a reload. A local send or answer clears the restored status, because it is about to be wrong.

A `409` means the chat is busy. A `400` means the route could not accept the message. Model errors can appear inside a successful HTTP stream, so also display the error from `useChat`.

## 8. Stop on purpose, or just lose the stream

Stopping and losing a connection are different events.
- **Stop** is a decision. The browser asks the server to cancel the turn, Atlas cancels the owner, records `cancelled` and denies pending approvals. The messages stay.
- **A lost stream** is an accident: a reload, a closed tab, a dropped network. Nothing asked Atlas to stop, and step 5 keeps the turn going. Read the thread status and restore. Do not send the question again.

The stop route needs the live owner handle. A second handle cannot cancel the first turn: Atlas raises `RuntimeBusyError`, because one worker owns the thread. That is why step 4 keeps the map.

`app/api/chat/control/route.ts`

```ts
import { z } from 'zod'

import { beginTurn, ownerTurn, settleTurn, threadStatus } from '../../agents'

const controlRequest = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  action: z.enum(['stop', 'resume']),
})

export async function POST(request: Request) {
  const parsed = controlRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response('Expected a chat id and an action.', { status: 400 })

  const { id, action } = parsed.data

  if (action === 'stop') {
    const turn = ownerTurn(id)
    if (turn === undefined) return Response.json({ status: (await threadStatus(id)).status })
    const status = await turn.agent.stop()
    turn.controller.abort()
    return Response.json({ status: status.status })
  }

  const turn = beginTurn(id)
  if (turn === undefined) {
    return Response.json({ status: (await threadStatus(id)).status }, { status: 409 })
  }
  try {
    await turn.agent.resume()
    return Response.json({ status: (await turn.agent.status()).status })
  } finally {
    settleTurn({ threadId: id, turn })
  }
}
```

Stop awaits the cancel, then `stop()` from `useChat` closes the browser's own stream, then the page re-reads the thread. A Stop that lands before the reply has started leaves nothing to cancel yet: the route answers with the stored status, the controller keeps the next model call from starting, and the thread settles to `cancelled` a moment later. If this process does not own the turn, the route returns the stored status instead of pretending it stopped something.

**Resume** continues a `recoverable` thread from its committed records, without the original prompt, and returns when the whole turn has run. The page re-reads afterwards. A thread that already finished has nothing to resume, so the call does nothing.

The map lives in one process. A deployment with several replicas needs one owner per thread and a way for the other replica to ask it: a shared runtime plus a worker, as in [Durable agents](./durable.md). The status read works across replicas already, because it reads the database.

## 9. Check it yourself

Start your model server. Substitute its base URL, including `/v1`, and model ID. Set `MODEL_API_KEY` only if the server needs one. Run Next.js with Node:

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000` and keep the Network tab open.
1. Send `Plan three days in Rome.` One reply grows under **Planner**. The request body holds one `message`, and the chat ID is in the browser storage.
2. Send `Hold a seat for the day trip.` A card shows `reserve_train` and its input. The reply pauses: no seat exists yet.
3. Press **Approve**. The card turns into `Demo seat held: …` and a one-line confirmation.
4. Ask for a second seat. Reload before you decide. The plan and the card return at once with `awaiting-approval`, from a single snapshot request, and **Approve** works from the restored page.
5. Reload after a reply. Both the text and the seat line are still there. No model call is made and nothing polls.
6. Ask for a long plan and press **Stop**. The status becomes `cancelled` and the next message is accepted. A stopped turn is not resumed by a later message.
7. Ask for a long plan and **reload** instead. The committed messages paint at once, one `?wait=1` request stays open, and the rest of the reply appears when the turn settles. Repeat the test and press **Stop** before the reply finishes. This cancels the turn even after a reload.
8. Open the address in a fresh tab. Its first request uses a different chat ID, and its reply does not know about Rome.
9. Stop the model server and send a message. The page shows an error and keeps the messages. Start the model server and send again.

The exact wording varies by model. If the planner forgets the city, compare the chat IDs in the two requests and check that both opened the same `chat.sqlite`.

**Before sharing this app:** A chat ID is not proof of ownership. Authenticate the caller and look up the thread by both account and chat ID. Authorize the reviewer before you accept an approval. Limit request size and rate, and allow only one active request per thread. Keep `chat.sqlite` out of source control. For hosts without persistent local disk, use a shared [PostgreSQL runtime](./durable.md#pick-a-backend).

## See a working example

Compare your [data and tool setup](../examples/web-chat/app/api/agents.ts), [chat route](../examples/web-chat/app/api/chat/route.ts), [control route](../examples/web-chat/app/api/chat/control/route.ts), [React page](../examples/web-chat/app/page.tsx), [message list](../examples/web-chat/app/message.tsx), [layout](../examples/web-chat/app/layout.tsx) and [Next.js configuration](../examples/web-chat/next.config.ts) with the complete example.

To run it beside your version, stop the first server. From the directory with the dependencies and environment settings above:

```sh
cp -R node_modules/@byatlas/agent-sdk/examples/web-chat ./planner
node node_modules/next/dist/bin/next dev planner --hostname 127.0.0.1
```
