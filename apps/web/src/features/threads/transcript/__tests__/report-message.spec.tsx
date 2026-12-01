import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { EAttachmentStore } from '@dltech/atlas-core'
import { ETranscriptKind, type ReportItem, type TranscriptRow } from '../../data/transcript-items'
import { ETurnKind, type Turn } from '../../data/transcript-turns'
import { TurnView, type TranscriptActions } from '../transcript-turn'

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

const MULTILINE_REPORT = 'Found 3 issues\n\n- the vault is open\n- the audit log is empty'

const report: ReportItem = {
  kind: ETranscriptKind.Report,
  id: 'evt_8',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  elapsed: '5s',
  failed: false,
  report: MULTILINE_REPORT,
}

const builder: ReportItem = {
  ...report,
  id: 'evt_9',
  agentId: 'thr_builder',
  agentType: 'builder',
  intent: 'ledger slice',
}

const teammate: ReportItem = {
  ...report,
  agentType: 'teammate',
  intent: 'Rewrite: foundation contracts',
  report: 'History rewrite is done',
}

const failed: ReportItem = {
  kind: ETranscriptKind.Report,
  id: 'evt_11',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  elapsed: '5s',
  failed: true,
  errorText: 'the sandbox went away',
}

const detached: Extract<TranscriptRow, { kind: ETranscriptKind.Agent }> = {
  kind: ETranscriptKind.Agent,
  id: 'evt_10',
  text: 'Rebased onto main',
  streaming: false,
  sender: 'From Fix login',
}

const ACTIONS: TranscriptActions = {
  rewind: null,
  summarise: null,
  resume: null,
  openChanges: null,
  openAgent: null,
  openPodSize: null,
}

const reportTurn = (item: ReportItem): Turn => ({
  kind: ETurnKind.Report,
  id: item.id,
  item,
})

const mount = async (element: React.ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(element)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const mountTurn = (turn: Turn, actions: TranscriptActions = ACTIONS) =>
  mount(<TurnView turn={turn} now={0} userName={undefined} actions={actions} />)

const click = (element: Element | null | undefined) =>
  act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })

const buttonNamed = (name: string) =>
  [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes(name))

const captionText = () =>
  document.body.querySelector('[data-slot="message-caption"]')?.textContent ?? undefined

describe('TurnView report routing', () => {
  it('collapses an explore report to one line', async () => {
    await mountTurn(reportTurn(report))

    expect(captionText()).toBeUndefined()
    expect(buttonNamed('explore, vault audit reported')).toBeDefined()
    expect(document.body.textContent).not.toContain('Found 3 issues')
    expect(document.body.textContent).not.toContain('the vault is open')
  })

  it('collapses a builder report to one line', async () => {
    await mountTurn(reportTurn(builder))

    expect(captionText()).toBeUndefined()
    expect(buttonNamed('builder, ledger slice reported')).toBeDefined()
    expect(document.body.textContent).not.toContain('Found 3 issues')
  })

  it('expands the full markdown report on click and collapses it again', async () => {
    await mountTurn(reportTurn(report))

    await click(buttonNamed('explore, vault audit reported'))

    const text = document.body.textContent ?? ''
    expect(text).toContain('Found 3 issues')
    expect(text).toContain('the vault is open')
    expect(text).toContain('the audit log is empty')

    await click(buttonNamed('explore, vault audit reported'))

    expect(document.body.textContent).not.toContain('Found 3 issues')
  })

  it('opens the reporting sub-agent from the expanded line', async () => {
    const openAgent = mock((_id: string) => undefined)
    await mountTurn(reportTurn(report), { ...ACTIONS, openAgent })

    await click(buttonNamed('explore, vault audit reported'))
    await click(buttonNamed('Open in Agents'))

    expect(openAgent).toHaveBeenCalledWith('thr_child')
  })

  it('keeps a failed report compact with its error', async () => {
    await mountTurn(reportTurn(failed))

    expect(captionText()).toBeUndefined()
    expect(document.body.textContent).not.toContain('the sandbox went away')

    await click(buttonNamed('explore, vault audit failed'))

    expect(document.body.textContent).toContain('the sandbox went away')
  })

  it('shows the files a report came with in its expanded body', async () => {
    const withFile: ReportItem = {
      ...report,
      attachments: [
        {
          id: 'up_1',
          name: 'build.log',
          mediaType: 'text/plain',
          size: 24,
          content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'a/build.log' },
        },
      ],
    }
    await mountTurn(reportTurn(withFile))

    expect(document.body.textContent).not.toContain('build.log')

    await click(buttonNamed('explore, vault audit reported'))

    expect(document.body.textContent).toContain('build.log')
  })

  it('keeps the full card for a teammate report', async () => {
    const openAgent = mock((_id: string) => undefined)
    await mountTurn(reportTurn(teammate), { ...ACTIONS, openAgent })

    expect(captionText()).toBe('From Rewrite: foundation contracts')
    expect(document.body.textContent).toContain('History rewrite is done')
    expect(buttonNamed('Open in Agents')).toBeUndefined()
    expect(openAgent).not.toHaveBeenCalled()
  })

  it('shows the files a teammate report came with on its card', async () => {
    const withFile: ReportItem = {
      ...teammate,
      attachments: [
        {
          id: 'up_2',
          name: 'rewrite-plan.md',
          mediaType: 'text/markdown',
          size: 40,
          content: { store: EAttachmentStore.Upload, uploadId: 'up_2', pathname: 'a/plan.md' },
        },
      ],
    }
    await mountTurn(reportTurn(withFile))

    expect(captionText()).toBe('From Rewrite: foundation contracts')
    expect(document.body.textContent).toContain('rewrite-plan.md')
  })

  it('leaves a message from a detached session as a card', async () => {
    await mountTurn({ kind: ETurnKind.AgentSaid, id: detached.id, item: detached })

    expect(captionText()).toBe('From Fix login')
    expect(document.body.textContent).toContain('Rebased onto main')
  })
})
