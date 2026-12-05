import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { EPodPowerPhase, ESandboxWakeStage, ESandboxWakeState } from '@dltech/atlas-core'
import { sandboxWakeEntryOf, type PodStartFacts } from '@dltech/atlas-client/transcript'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { ENoticeTone, type NoticeItem } from '../../data/transcript-items'
import { ETranscriptKind } from '../../data/transcript-kind'
import { TranscriptNotice } from '../transcript-notice'

const STARTED_AT = '2026-12-04T14:48:47.901Z'
const START_MS = Date.parse(STARTED_AT)

const AGENT37_REASON =
  'The operation timed out before the instance was ready. Try again, and contact support if it persists.'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const entry = sandboxWakeEntryOf({
  key: 'evt_wake',
  wake: {
    wakeId: 'wake-1',
    provider: 'agent37',
    instanceId: 'cgzg546qxw',
    sleptForMs: undefined,
    startedAt: STARTED_AT,
    startedSeq: 3145,
    state: ESandboxWakeState.Waking,
    stage: ESandboxWakeStage.Wake,
    durationMs: undefined,
    reason: undefined,
    report: 'session 73e8df93',
    failure: undefined,
    sandboxReason: undefined,
  },
})

const itemOf = (over: Partial<NoticeItem> = {}): NoticeItem => ({
  kind: ETranscriptKind.Notice,
  id: 'evt_wake',
  title: entry.text,
  body: '',
  tone: ENoticeTone.Quiet,
  wake: entry,
  wakeLatest: true,
  copy: { label: 'Copy report', text: 'session 73e8df93' },
  ...over,
})

const failedPod = {
  phase: EPodPowerPhase.Failed,
  sandboxReason: AGENT37_REASON,
  agent37Status: ESandboxStatus.Failed,
}
const noPod = { phase: undefined, sandboxReason: undefined, agent37Status: undefined }

const expandedTextOf = async (args: {
  item: NoticeItem
  now: number
  pod: PodStartFacts
}): Promise<string> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<TranscriptNotice {...args} />))
  const trigger = container.querySelector('[data-slot="trace-collapsible-trigger"]')
  await act(async () => trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  const text = container.textContent ?? ''
  await act(async () => root.unmount())
  container.remove()
  return text
}

describe('the wake row on the web transcript', () => {
  it('says what the panel says when Agent37 reports the pod failed, with Retry beside it', async () => {
    const html = renderToStaticMarkup(
      <TranscriptNotice
        item={itemOf()}
        now={START_MS + 3_000}
        pod={failedPod}
        onRetryWake={() => undefined}
      />,
    )
    expect(html).toContain('couldn&#x27;t start this pod')
    expect(html).toContain('Retry')
    expect(html).toContain('Copy report')
    expect(html).not.toContain('animate-spin')
    const text = await expandedTextOf({ item: itemOf(), now: START_MS + 3_000, pod: failedPod })
    expect(text).toContain(AGENT37_REASON)
    expect(text).toContain('Your files are safe.')
  })

  it('counts the wait and shows the Agent37 status and the slow note from the live clock', async () => {
    const early = renderToStaticMarkup(
      <TranscriptNotice item={itemOf()} now={START_MS + 12_000} pod={noPod} />,
    )
    expect(early).toContain('Waking sandbox… 12 s')
    expect(early).toContain('animate-spin')
    expect(early).not.toContain('Retry')
    const late = await expandedTextOf({
      item: itemOf(),
      now: START_MS + 150_000,
      pod: {
        phase: EPodPowerPhase.Starting,
        sandboxReason: undefined,
        agent37Status: ESandboxStatus.Waking,
      },
    })
    expect(late).toContain('Waking sandbox… 2 min 30 s')
    expect(late).toContain(
      'Agent37 reports the pod waking for 2 min 30 s. This is taking longer than usual.',
    )
  })

  it('calls the same wake action the panel play button calls', async () => {
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    let retries = 0
    const root = createRoot(container)
    await act(async () =>
      root.render(
        <TranscriptNotice
          item={itemOf()}
          now={START_MS + 3_000}
          pod={failedPod}
          onRetryWake={() => (retries += 1)}
        />,
      ),
    )
    const retry = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Retry',
    )
    await act(async () => retry?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(retries).toBe(1)
    await act(async () => root.unmount())
    container.remove()
  })
})
