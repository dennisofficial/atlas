import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { EAttachmentStore } from '@dltech/atlas-core'
import { ETranscriptKind, type ReportItem } from '../../data/transcript-items'
import { ReportMessage } from '../transcript-agents'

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

const report: ReportItem = {
  kind: ETranscriptKind.Report,
  id: 'evt_8',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  elapsed: '5s',
  failed: false,
  report: 'Found 3 issues',
}

const teammate: ReportItem = {
  ...report,
  agentType: 'teammate',
  intent: 'Rewrite: foundation contracts',
  report: 'History rewrite is done',
}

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

const buttonNamed = (name: string) =>
  [...document.querySelectorAll('button')].find((button) => button.textContent?.includes(name))

const captionText = () =>
  document.querySelector('[data-slot="message-caption"]')?.textContent ?? undefined

describe('ReportMessage', () => {
  it('shows a sub-agent report as a From card with its text', async () => {
    await mount(<ReportMessage item={report} now={0} onOpenAgent={null} />)

    expect(captionText()).toBe('From explore (vault audit)')
    expect(document.body.textContent).toContain('Found 3 issues')
  })

  it('opens the reporting sub-agent', async () => {
    const openAgent = mock((_id: string) => undefined)
    await mount(<ReportMessage item={report} now={0} onOpenAgent={openAgent} />)

    await act(async () => {
      buttonNamed('Open in Agents')?.click()
    })

    expect(openAgent).toHaveBeenCalledWith('thr_child')
  })

  it('shows the files a report came with', async () => {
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
    await mount(<ReportMessage item={withFile} now={0} onOpenAgent={null} />)

    expect(document.body.textContent).toContain('build.log')
  })

  it('names a teammate by its session title and offers no agent link', async () => {
    await mount(<ReportMessage item={teammate} now={0} onOpenAgent={() => undefined} />)

    expect(captionText()).toBe('From Rewrite: foundation contracts')
    expect(buttonNamed('Open in Agents')).toBeUndefined()
  })
})
