import { useEffect, useMemo, useRef, useState } from 'react'

import type { TerminalRow } from '@dltech/atlas-protocol'
import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'
import { Button } from '@dltech/atlas-ui/components/button'

import { OperatorInputCard } from '@/features/threads/operator-input-card'
import { ThreadComposer } from '@/features/threads/thread-composer'

import { populatedPaneValue } from './panel/__tests__/fixture'
import { SessionPaneProvider } from './panel/pane-value'
import { TerminalTab } from './terminal/terminal-tab'
import type { TerminalTransportOf } from './terminal/terminal-api'

const meta = {
  title: 'Sessions/Composer focus',
  parameters: { layout: 'fullscreen' },
}

export default meta

const PROMPT = 'Paste the login code from your email'
const ARRIVAL_DELAY_MS = 1500
const SCROLLBACK = '$ ls\r\nsrc  package.json  bun.lock\r\n$ '

const Composer = () => {
  const [value, setValue] = useState('')
  const [arrived, setArrived] = useState(false)
  const [armed, setArmed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const handleArm = () => {
    setArrived(false)
    setArmed(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setArmed(false)
      setArrived(true)
    }, ARRIVAL_DELAY_MS)
  }

  const handleSubmit = () => setValue('')

  const handleAnswer = () => setArrived(false)

  return (
    <div className="flex h-full flex-col justify-end gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Type into the composer, then wait {String(ARRIVAL_DELAY_MS)}ms for the request to arrive.
        </p>
        <Button size="sm" variant="outline" onClick={handleArm}>
          {armed ? 'Request arriving…' : 'Simulate background request'}
        </Button>
      </div>
      {arrived ? (
        <OperatorInputCard description={PROMPT} submitting={false} onSubmit={handleAnswer} />
      ) : null}
      <ThreadComposer
        value={value}
        onValueChange={setValue}
        onSubmit={handleSubmit}
        sending={false}
        placeholder="Message Atlas…"
      />
    </div>
  )
}

const row = (overrides: Partial<TerminalRow> = {}): TerminalRow => ({
  terminalId: 't1',
  ordinal: 1,
  name: 'Terminal 1',
  state: 'open',
  exitCode: null,
  signal: null,
  endedReason: null,
  createdAt: 1,
  endedAt: null,
  ...overrides,
})

const TerminalReadScene = () => {
  const [readPending, setReadPending] = useState(false)
  const [readComplete, setReadComplete] = useState(false)
  const finishRead = useRef<(() => void) | undefined>(undefined)
  const transportOf = useMemo<TerminalTransportOf>(
    () => (args) => ({
      list: async () => [row()],
      open: async () => ({ state: 'open', terminalId: 't1', pid: 1 }),
      write: () => undefined,
      resize: () => undefined,
      close: async () => undefined,
      rename: async () => undefined,
      read: () =>
        new Promise((resolve) => {
          setReadPending(true)
          finishRead.current = () => {
            resolve({
              offset: 0,
              data: btoa(SCROLLBACK),
              totalBytes: SCROLLBACK.length,
              exited: null,
            })
            setReadPending(false)
            setReadComplete(true)
          }
        }),
      reconnect: () => args.onLink(ETerminalConnection.Connected),
      dispose: () => undefined,
    }),
    [],
  )

  const handleRead = () => finishRead.current?.()

  return (
    <div className="grid min-h-svh gap-4 bg-background p-4 md:grid-cols-2">
      <Composer />
      <div className="flex min-h-0 flex-col gap-2">
        <Button disabled={!readPending} onClick={handleRead}>
          {readComplete ? 'Scrollback loaded' : 'Complete background terminal read'}
        </Button>
        <div className="h-[32rem] min-h-0 overflow-hidden bg-card">
          <SessionPaneProvider value={populatedPaneValue()}>
            <TerminalTab transportOf={transportOf} />
          </SessionPaneProvider>
        </div>
      </div>
    </div>
  )
}

export const BackgroundRequestArrival = {
  render: () => (
    <div className="mx-auto flex min-h-svh w-full max-w-xl flex-col px-4 py-6">
      <Composer />
    </div>
  ),
}

export const TerminalReadArrival = {
  render: () => <TerminalReadScene />,
}
