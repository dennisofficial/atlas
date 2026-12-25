import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { EAgentStatus, toCallId } from '@dltech/atlas-core'
import {
  agentMembersOf,
  ECallState,
  ECardMemberKind,
  EShellTone,
} from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import { loadHighlighter } from '@dltech/atlas-ui/lib/highlighter'

import {
  EEditBody,
  ETranscriptKind,
  type ReportItem,
  type SpawnItem,
} from '../../data/transcript-items'
import { toolCallItemOf } from '../../data/transcript-tools'
import { ThreadPanelProvider, type ThreadPanelValue } from '../../panel/thread-panel-context'
import { SpawnGroupDisclosureProvider } from '../spawn-group-disclosure'
import { SpawnGroupView, SpawnRowView } from '../transcript-agents'
import { ReportNotice } from '../transcript-reports'
import { ToolRow } from '../transcript-tool-row'

beforeAll(async () => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await loadHighlighter('typescript')
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const panelOf = (overrides: Partial<ThreadPanelValue>): ThreadPanelValue => ({
  threadId: 'thr_1',
  loaded: true,
  error: null,
  working: false,
  changesPath: undefined,
  agentId: undefined,
  openChanges: () => undefined,
  openAgent: () => undefined,
  openDetails: () => undefined,
  clearAgent: () => undefined,
  contextPath: undefined,
  openContextFile: () => undefined,
  closeContextFile: () => undefined,
  closePanel: () => undefined,
  ...overrides,
})

const mount = async (args: { panel: ThreadPanelValue; element: React.ReactElement }) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(<ThreadPanelProvider value={args.panel}>{args.element}</ThreadPanelProvider>)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })

const buttonNamed = (name: string) =>
  [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes(name))

const groupHeader = () => document.body.querySelector('button[aria-expanded]')

const editToggle = () => document.body.querySelector('button[data-part="trigger"]')

const groupRows = () => document.body.querySelector('[data-slot="subagent-group-rows"]')

const spawn: SpawnItem = {
  kind: ETranscriptKind.Spawn,
  id: 'evt_3',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Finished,
  brief: 'Audit the vault',
  result: 'Found 3 issues',
  at: '2026-10-22T10:00:03.000Z',
  endedAt: '2026-10-22T10:00:09.000Z',
}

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

describe('ToolRow', () => {
  it('opens Changes at the edited path', async () => {
    const openChanges = mock((_path?: string) => undefined)
    await mount({
      panel: panelOf({ openChanges }),
      element: (
        <ToolRow
          onOpenChanges={openChanges}
          call={{
            id: 'c1',
            kind: EToolKind.Edit,
            state: EToolState.Done,
            label: 'src/a.ts',
            path: '/repo/src/a.ts',
          }}
        />
      ),
    })
    await click(buttonNamed('src/a.ts') ?? document.querySelector('button[aria-label^="Open"]'))
    expect(openChanges).toHaveBeenCalledWith('/repo/src/a.ts')
  })

  it('keeps dictated content closed while running and still opens Changes', async () => {
    const openChanges = mock((_path?: string) => undefined)
    await mount({
      panel: panelOf({ openChanges }),
      element: (
        <ToolRow
          onOpenChanges={openChanges}
          call={{
            id: 'c1',
            kind: EToolKind.Edit,
            state: EToolState.Running,
            label: 'src/a.ts',
            path: '/repo/src/a.ts',
            change: {
              kind: EEditBody.Content,
              text: 'const a = 1',
              firstLine: 1,
              total: 1,
            },
          }}
        />
      ),
    })
    expect(document.body.textContent).not.toContain('const a = 1')
    await click(document.querySelector('button[aria-label^="Open"]'))
    expect(openChanges).toHaveBeenCalledWith('/repo/src/a.ts')
    expect(document.body.textContent).not.toContain('const a = 1')
    await click(editToggle())
    expect(document.body.textContent).toContain('const a = 1')
    expect(openChanges).toHaveBeenCalledTimes(1)
  })

  it('highlights dictated content by the language of its path', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <ToolRow
          onOpenChanges={() => undefined}
          call={{
            id: 'c1',
            kind: EToolKind.Edit,
            state: EToolState.Running,
            label: 'src/a.ts',
            path: '/repo/src/a.ts',
            change: {
              kind: EEditBody.Content,
              text: 'export const a = 1\nconst b = ',
              firstLine: 1,
              total: 2,
            },
          }}
        />
      ),
    })
    await click(editToggle())
    const lines = document.querySelectorAll('[data-slot="code-block-line"]')
    expect(lines).toHaveLength(2)
    expect(lines[0]?.innerHTML).toContain('--shiki-dark')
    expect(lines[1]?.textContent).toContain('const b =')
  })

  it('opens and closes the diff of a settled edit from its arrow', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <ToolRow
          onOpenChanges={() => undefined}
          call={{
            id: 'c1',
            kind: EToolKind.Edit,
            state: EToolState.Done,
            label: 'src/a.ts',
            path: '/repo/src/a.ts',
            change: {
              kind: EEditBody.Diff,
              added: 1,
              removed: 0,
              lines: [{ kind: 'add', text: 'added line', newNumber: 1 }],
            },
          }}
        />
      ),
    })
    expect(document.body.textContent).not.toContain('added line')
    expect(editToggle()?.getAttribute('aria-expanded')).toBe('false')
    await click(editToggle())
    expect(document.body.textContent).toContain('added line')
    expect(document.querySelector('[data-kind="add"]')).not.toBeNull()
    await click(editToggle())
    expect(document.body.textContent).not.toContain('added line')
  })

  it('says how many lines a closed edit changed', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <ToolRow
          onOpenChanges={() => undefined}
          call={toolCallItemOf({
            callId: toCallId('c1'),
            name: 'edit',
            input: { path: 'src/a.ts' },
            output: {
              path: 'src/a.ts',
              diff: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,2 @@\n one\n+const two = 2\n',
            },
            modelText: '',
            state: ECallState.Ok,
            note: null,
            at: null,
            settledAt: null,
            attachments: [],
          })}
        />
      ),
    })
    expect(document.body.textContent).toContain('+1 \u22120')
    expect(document.body.textContent).not.toContain('const two = 2')
  })

  it('renders an edit without a path as a plain row', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <ToolRow
          onOpenChanges={() => undefined}
          call={{
            id: 'c1',
            kind: EToolKind.Edit,
            state: EToolState.Done,
            label: 'src/a.ts',
          }}
        />
      ),
    })
    expect(document.querySelector('button[aria-label^="Open"]')).toBeNull()
  })
})

describe('ToolRow without actions', () => {
  it('opens the diff from the whole line', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <ToolRow
          onOpenChanges={null}
          call={{
            id: 'c1',
            kind: EToolKind.Edit,
            state: EToolState.Done,
            label: 'src/a.ts',
            path: '/repo/src/a.ts',
            change: {
              kind: EEditBody.Diff,
              added: 1,
              removed: 0,
              lines: [{ kind: 'add', text: 'added line', newNumber: 1 }],
            },
          }}
        />
      ),
    })
    expect(document.body.textContent).not.toContain('added line')
    await click(buttonNamed('src/a.ts'))
    expect(document.body.textContent).toContain('added line')
  })

  it('renders an edit without a navigation button', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <ToolRow
          onOpenChanges={null}
          call={{
            id: 'c1',
            kind: EToolKind.Edit,
            state: EToolState.Done,
            label: 'src/a.ts',
            path: '/repo/src/a.ts',
          }}
        />
      ),
    })
    expect(document.querySelector('button[aria-label^="Open"]')).toBeNull()
  })
})

describe('SpawnRowView', () => {
  it('carries the spawn DOM id, the intent and the result detail', async () => {
    await mount({
      panel: panelOf({}),
      element: <SpawnRowView item={spawn} now={0} onOpenAgent={null} />,
    })
    expect(document.getElementById('agent-spawn-thr_child')).not.toBeNull()
    expect(document.body.textContent).toContain('vault audit')
    expect(document.body.textContent).toContain('Found 3 issues')
  })

  it('opens the agent from the whole row', async () => {
    const openAgent = mock((_id: string) => undefined)
    await mount({
      panel: panelOf({ openAgent }),
      element: <SpawnRowView item={spawn} now={0} onOpenAgent={openAgent} />,
    })
    await click(document.querySelector('button'))
    expect(openAgent).toHaveBeenCalledWith('thr_child')
  })

  it('shows the files summary of an ended sub-agent', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnRowView
          item={{ ...spawn, files: { count: 7, added: 484, removed: 328 } }}
          now={0}
          onOpenAgent={null}
        />
      ),
    })
    expect(document.body.textContent).toContain('7 files')
    expect(document.body.textContent).toContain('+484')
    expect(document.body.textContent).toContain('\u2212328')
  })

  it('shows the files summary of a sub-agent that is still running', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnRowView
          item={{
            ...spawn,
            status: EAgentStatus.Running,
            files: { count: 3, added: 12, removed: 4 },
          }}
          now={0}
          onOpenAgent={null}
        />
      ),
    })
    expect(document.body.textContent).toContain('3 files')
    expect(document.body.textContent).toContain('+12')
    expect(document.body.textContent).toContain('\u22124')
  })

  it('shows no files summary for a running sub-agent that has not edited yet', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnRowView
          item={{ ...spawn, status: EAgentStatus.Running }}
          now={0}
          onOpenAgent={null}
        />
      ),
    })
    expect(document.querySelector('[data-slot="files-changed"]')).toBeNull()
  })
})

describe('SpawnGroupView', () => {
  it('renders a lone sub-agent as the card, titled by its intent', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnGroupView
          groupKey="row-1"
          members={agentMembersOf([spawn])}
          now={0}
          onOpenAgent={null}
        />
      ),
    })

    expect(document.body.textContent).toContain('vault audit')
    expect(document.body.textContent).toContain('1 done')
    expect(document.getElementById('agent-spawn-thr_child')).not.toBeNull()
  })

  it('renders a shell member with its command and a terminal tile', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnGroupView
          groupKey="row-1"
          members={[
            {
              kind: ECardMemberKind.Shell,
              item: {
                id: 'sh_watch',
                command: 'bun run watch',
                tone: EShellTone.Running,
                at: '2026-12-11T10:00:00.000Z',
              },
            },
          ]}
          now={0}
          onOpenAgent={null}
        />
      ),
    })

    expect(document.body.textContent).toContain('bun run watch')
    expect(document.body.textContent).toContain('1 running')
    expect(document.body.querySelector('.lucide-terminal')).not.toBeNull()
  })

  it('groups consecutive spawns behind one header', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnGroupView
          groupKey="row-1"
          members={agentMembersOf([
            spawn,
            { ...spawn, id: 'evt_4', agentId: 'thr_child_2', intent: 'second audit' },
          ])}
          now={0}
          onOpenAgent={null}
        />
      ),
    })
    expect(document.body.textContent).toContain('2 sub-agents')
    expect(document.body.textContent).toContain('2 done')
    expect(document.getElementById('agent-spawn-thr_child')).not.toBeNull()
    expect(document.getElementById('agent-spawn-thr_child_2')).not.toBeNull()
  })

  it('caps the list and reveals the rest from a Show all row', async () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      ...spawn,
      id: `evt_${index}`,
      agentId: `thr_child_${index}`,
      intent: `audit ${index}`,
    }))
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnGroupView
          groupKey="row-1"
          members={agentMembersOf(many)}
          now={0}
          onOpenAgent={null}
        />
      ),
    })
    expect(document.getElementById('agent-spawn-thr_child_4')).not.toBeNull()
    expect(document.getElementById('agent-spawn-thr_child_5')).toBeNull()
    await click(buttonNamed('Show all 8'))
    expect(document.getElementById('agent-spawn-thr_child_7')).not.toBeNull()
    expect(buttonNamed('Show all 8')).toBeUndefined()
  })

  it('shows the rows of a finished lone sub-agent without a click', async () => {
    await mount({
      panel: panelOf({}),
      element: (
        <SpawnGroupView
          groupKey="row-1"
          members={agentMembersOf([spawn])}
          now={0}
          onOpenAgent={null}
        />
      ),
    })

    expect(groupHeader()?.getAttribute('aria-expanded')).toBe('true')
    expect(groupRows()?.hasAttribute('hidden')).toBe(false)
  })

  it('keeps a collapse when the list unmounts the card and mounts it again', async () => {
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const view = (shown: boolean) => (
      <ThreadPanelProvider value={panelOf({})}>
        <SpawnGroupDisclosureProvider>
          {shown ? (
            <SpawnGroupView
              groupKey="row-1"
              members={agentMembersOf([spawn])}
              now={0}
              onOpenAgent={null}
            />
          ) : null}
        </SpawnGroupDisclosureProvider>
      </ThreadPanelProvider>
    )
    await act(async () => root.render(view(true)))
    await click(groupHeader())
    expect(groupHeader()?.getAttribute('aria-expanded')).toBe('false')

    await act(async () => root.render(view(false)))
    await act(async () => root.render(view(true)))

    expect(groupHeader()?.getAttribute('aria-expanded')).toBe('false')
    expect(groupRows()?.hasAttribute('hidden')).toBe(true)
    await act(async () => root.unmount())
  })
})

describe('ReportNotice', () => {
  it('hides the open button without an action', async () => {
    await mount({
      panel: panelOf({}),
      element: <ReportNotice item={report} onOpenAgent={null} />,
    })
    expect(buttonNamed('Open in Agents')).toBeUndefined()
  })

  it('opens the reporting agent', async () => {
    const openAgent = mock((_id: string) => undefined)
    await mount({
      panel: panelOf({ openAgent }),
      element: <ReportNotice item={report} onOpenAgent={openAgent} />,
    })
    await click(buttonNamed('reported'))
    await click(buttonNamed('Open in Agents'))
    expect(openAgent).toHaveBeenCalledWith('thr_child')
  })
})
