import { describe, expect, it } from 'bun:test'

import { PacedOutbox } from '../paced-outbox'

const MEBIBYTE = 1024 * 1024

const slowSocket = () => {
  const sent: string[] = []
  let buffered = 0
  return {
    sent,
    empty: () => {
      buffered = 0
    },
    send: (text: string) => {
      sent.push(text)
      buffered += text.length
    },
    getBufferedAmount: () => buffered,
  }
}

describe('PacedOutbox', () => {
  it('holds later frames while a large one leaves, and sends them in order once it drains', () => {
    const socket = slowSocket()
    const outbox = new PacedOutbox(socket)
    const large = 'x'.repeat(20 * MEBIBYTE)

    outbox.send(large)
    outbox.send('pong')
    outbox.send('result')
    expect(socket.sent).toEqual([large])

    socket.empty()
    outbox.flush()
    expect(socket.sent).toEqual([large, 'pong', 'result'])
  })

  it('sends at once while the socket keeps up', () => {
    const socket = slowSocket()
    const outbox = new PacedOutbox(socket)

    outbox.send('one')
    outbox.send('two')

    expect(socket.sent).toEqual(['one', 'two'])
  })

  it('sends nothing held for a connection that closed', () => {
    const socket = slowSocket()
    const outbox = new PacedOutbox(socket)
    outbox.send('x'.repeat(2 * MEBIBYTE))
    outbox.send('late')

    outbox.clear()
    socket.empty()
    outbox.flush()

    expect(socket.sent).toHaveLength(1)
  })
})
