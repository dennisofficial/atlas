'use client'

import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, type UIMessage } from 'ai'
import { useState, type SubmitEvent } from 'react'

const transport = new DefaultChatTransport({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ id, messages }) => ({
    body: { id, message: messages.at(-1) },
  }),
})

function Message({ message }: { message: UIMessage }) {
  const text = message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
  if (!text) return null

  return (
    <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      <strong>{message.role === 'user' ? 'You' : 'Planner'}</strong>
      <br />
      {text}
    </p>
  )
}

export default function Page() {
  const [draft, setDraft] = useState('')
  const { messages, sendMessage, status, stop, error } = useChat({ transport })
  const busy = status === 'submitted' || status === 'streaming'

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setDraft('')
    void sendMessage({ text })
  }

  return (
    <main style={{ maxWidth: '38rem', margin: '3rem auto', padding: '0 1rem' }}>
      <h1>Trip planner</h1>
      {messages.length === 0 && <p>Try “Plan three days in Rome.”</p>}
      {messages.map((message) => (
        <Message key={message.id} message={message} />
      ))}
      {busy && <p role="status">Planning…</p>}
      {error && (
        <p role="alert">Could not finish the plan. Check the model server and try again.</p>
      )}
      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
        <input
          aria-label="Message"
          placeholder="Ask the planner"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={4000}
          style={{ flex: 1, minWidth: 0, padding: 10, font: 'inherit' }}
        />
        {busy ? (
          <button type="button" onClick={() => void stop()}>
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!draft.trim()}>
            Send
          </button>
        )}
      </form>
    </main>
  )
}
