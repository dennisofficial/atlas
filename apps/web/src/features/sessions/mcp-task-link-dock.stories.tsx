import { useState } from 'react'

import type { McpTaskLinkApi } from '@dltech/atlas-client/session'
import { EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import type { SessionMcpTask } from '@dltech/atlas-protocol'
import { readingClasses } from '@dltech/atlas-ui/tokens'

import { OperatorInputCard } from '@/features/threads/operator-input-card'
import { ThreadComposer } from '@/features/threads/thread-composer'
import { McpTaskLinkDock } from './mcp-task-link-dock'
import { SessionRequestStack } from './operator-request-dock'
import { paneValueFixture } from './panel/__tests__/fixture'
import { SessionPaneProvider } from './panel/pane-value'

export default { title: 'Sessions/MCP task links', parameters: { layout: 'fullscreen' } }

const LINK = {
  key: 'alpine-813',
  host: 'console.cubix.example.com',
  url: 'https://console.cubix.example.com/servers/alpine/requests/813',
  message: 'Approve raising the player limit on Alpine from 16 to 24.',
  opened: false,
}

const TASK: SessionMcpTask = {
  id: 'task-1',
  toolCallId: 'cubix-request',
  threadId: 'thread-1',
  server: 'cubix-hosts',
  tool: 'check_request',
  status: EMcpTaskStatus.InputRequired,
  startedAt: '2026-12-28T15:01:46.000Z',
  links: [LINK],
}

const OTHER_TASK: SessionMcpTask = {
  ...TASK,
  id: 'task-2',
  toolCallId: 'github-request',
  server: 'github',
  tool: 'deploy_environment',
  startedAt: '2026-12-28T15:02:01.000Z',
  links: [
    {
      key: 'deployment-143',
      host: 'github.example.com',
      url: 'https://github.example.com/cubix/alpine/deployments/143',
      message: 'Review the production deployment for the Alpine server.',
      opened: true,
    },
  ],
}

const TWO_PAGES_TASK: SessionMcpTask = {
  ...TASK,
  links: [LINK, { ...LINK, key: 'sign-in', message: 'Sign in to Cubix Hosts first.' }],
}

const LONG_TASK: SessionMcpTask = {
  ...TASK,
  tool: 'check_request_for_game_server_configuration_change',
  links: [
    {
      ...LINK,
      url: `${LINK.url}?request=${'0123456789abcdef'.repeat(10)}&return_to=%2Fservers%2Falpine`,
      message: [
        LINK.message,
        'Check the following servers before approving the new region and player limits:',
        ...Array.from({ length: 20 }, (_, i) => `Alpine ${i + 1}: 16 → 24 players`),
        `Request ID: ${'60383bf7'.repeat(12)}`,
      ].join('\n'),
    },
  ],
}

function Scene({
  initial = [TASK],
  hold = false,
  failOnce = false,
  requestInput = false,
}: {
  initial?: SessionMcpTask[]
  hold?: boolean
  failOnce?: boolean
  requestInput?: boolean
}) {
  const [showInput, setShowInput] = useState(requestInput)
  const handleDismiss = () => setShowInput(false)
  const [tasks, setTasks] = useState(initial)
  const [draft, setDraft] = useState('')
  const [offline, setOffline] = useState(failOnce)
  const api: McpTaskLinkApi = {
    answerMcpTask: async ({ taskId, key, action }) => {
      if (offline) {
        setOffline(false)
        throw new Error('Offline')
      }
      const declines = action === EMcpTaskLinkAction.Decline
      if (declines && hold) return { answered: true }
      setTasks((current) =>
        current.map((task) => {
          if (task.id !== taskId) return task
          const links = (task.links ?? []).flatMap((link) => {
            if (link.key !== key) return [link]
            return declines ? [] : [{ ...link, opened: true }]
          })
          return { ...task, links }
        }),
      )
      return { answered: true }
    },
  }
  return (
    <SessionPaneProvider value={paneValueFixture()}>
      <div
        className={`mx-auto flex min-h-dvh w-full ${readingClasses.measure} flex-col justify-center gap-2 p-4`}
      >
        <SessionRequestStack>
          {showInput ? (
            <OperatorInputCard
              description="Paste the verification code for the backup store."
              submitting={false}
              onSubmit={handleDismiss}
              onCancel={handleDismiss}
            />
          ) : null}
          <McpTaskLinkDock tasks={tasks} api={api} />
        </SessionRequestStack>
        <ThreadComposer
          value={draft}
          onValueChange={setDraft}
          onSubmit={() => setDraft('')}
          sending={false}
          placeholder="Message Atlas…"
        />
      </div>
    </SessionPaneProvider>
  )
}

const decline = ({ canvasElement }: { canvasElement: HTMLElement }) => {
  canvasElement.querySelector<HTMLButtonElement>('[data-slot="card-footer"] button')?.click()
}

export const Unopened = { render: () => <Scene /> }
export const Opened = {
  render: () => <Scene initial={[{ ...TASK, links: [{ ...LINK, opened: true }] }]} />,
}
export const Declining = { render: () => <Scene hold />, play: decline }
export const ErrorState = { render: () => <Scene failOnce />, play: decline }
export const LongMessageAndUrl = { render: () => <Scene initial={[LONG_TASK]} /> }
export const TwoLinks = { render: () => <Scene initial={[TASK, OTHER_TASK]} /> }
export const TwoPagesOfOneTask = { render: () => <Scene initial={[TWO_PAGES_TASK]} /> }
export const WithOperatorInput = { render: () => <Scene requestInput /> }
