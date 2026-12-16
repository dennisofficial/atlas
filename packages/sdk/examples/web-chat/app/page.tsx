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
