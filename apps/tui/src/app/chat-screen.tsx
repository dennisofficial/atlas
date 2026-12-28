import React, { useMemo } from 'react'

import type { SignInEntry } from '@dltech/atlas-client/transcript'
import { shellCardsOf, spawnDockOf, spawnItemsOf } from '@dltech/atlas-client/transcript'
import { openTaskCallIdsOf } from '@dltech/atlas-client/transcript'
import { transcriptEventsOf } from '@dltech/atlas-client/stream'

import { ArchivedBanner } from '../ui/components/archived-banner'
import { NoticeStack } from '../ui/components/notice-stack'
import { Footer } from '../ui/components/footer'
import { HeaderBar } from '../ui/components/header-bar'
import { OperatorInputOverlay } from '../ui/components/operator-input'
import { Rewind } from '../ui/components/rewind'
import { Sidebar } from '../ui/components/sidebar'
import { Spans, type Span } from '../ui/components/spans'
import { Transcript } from '../ui/components/transcript'
import { useRailMarks } from '../ui/hooks/use-rail-marks'
import { createKeyRegistry, KeyRegistryContext } from '../ui/keys'
import { MIN_TRANSCRIPT_WIDTH, theme } from '../ui/theme'
import { sidebarWidth } from '../ui/sidebar-width-store'
import type { PendingRow, SidebarModel } from '../store'
import { isDrawerShellRunning } from './drawer-shells'
import { ChatOverlays } from './chat-overlays'
import type { ConnectionView } from './connection-view'
import { SlashMenu } from './slash-menu-view'
import type { CommandMenu } from './use-command-menu'
import type { ContextTreeControl } from './use-context-tree'
import type { OperatorInputControl } from './use-operator-input'
import type { RewindControl } from './use-rewind'
import type { ServicesDrawer } from './use-services-drawer'
import type { McpTasksControl } from './use-mcp-tasks'
import type { SessionComposer } from './use-session-composer'
import type { SessionTranscript } from './use-session-transcript'
import type { ShellsDrawer } from './use-shells-drawer'
import type { DiffStat } from './header-model'
import type { FooterStripControl } from './use-footer-strip'
import type { FooterContext, FooterLayout } from '../ui/footer-layout'
import type { SessionArchiveControl } from './use-session-archive'
import { modelWithAttentionFailure, type RunAttentionControl } from './use-run-attention'
import { EPodWake, type PodWake } from './use-session-wake'
import { podStartSignalOf, WAKE_RETRY_HINT, WAKE_RETRY_HINT_WITH_KEY } from '../ui/pod-start-signal'
import { ComposerPane } from './composer-pane'
import { SpeechPlayerLine } from '../ui/components/speech-player-line'
import type { SpeechPlayerControl } from './use-speech-player'
import { eventTypes } from './registered-plugins'
import { ReplacePodConfirm } from './replace-pod-confirm'

const BACK_HINT = '   esc back'

const RESTORE_HINT = 'Archived. Unarchive this conversation to send another message.'

const RAIL_HINT = '   ctrl+↑↓ your messages'

const noop = (): void => undefined

const controlHints = (args: { working: boolean; wake: PodWake }): readonly Span[] => [
  ...(args.working ? [{ text: '   esc stop', fg: theme.hint }] : []),
  ...(args.wake.state === EPodWake.Asleep ? [] : [{ text: '   r wake', fg: theme.hint }]),
]

export function ChatScreen(props: {
  transcript: SessionTranscript
  composer: SessionComposer
  pending: readonly PendingRow[]
  operator: OperatorInputControl
  attention: RunAttentionControl
  connection: ConnectionView
  wake: PodWake
  replacing: boolean
  archive: SessionArchiveControl
  width: number
  height: number
  cwd: string
  now: number
  sends: number
  working: boolean
  onReconnect: () => void
  choosingModel: boolean
  menu: CommandMenu
  rewind: RewindControl
  onMenuSelect: (index: number) => void
  sidebar: SidebarModel | null
  sidebarRoot: string
  clientVersion: string
  paneNow: number
  shellFold: { hidden: number; hiddenFailed: boolean }
  serviceFold: { hidden: number; hiddenFailed: boolean }
  shells: ShellsDrawer
  services: ServicesDrawer
  tasks: McpTasksControl
  context: ContextTreeControl
  openUrl: (url: string) => void
  onBeginSignIn: (entry: SignInEntry) => void
  onSelectSubagent: (agentId: string) => void
  onOpenTeammate: (sessionId: string) => void
  onShellKill: (shellId: string) => void
  header: { repo: string; diff: DiffStat | null }
  footer: FooterLayout
  footerContext: FooterContext
  footerStrip: FooterStripControl
  speech: SpeechPlayerControl
}): React.ReactNode {
  const { composer, transcript, attention, operator, connection, wake, archive } = props
  const { menu, rewind, shells, services } = props
  const registry = useMemo(() => createKeyRegistry(), [])
  const hints = controlHints({ working: props.working, wake })
  const podStart = podStartSignalOf({
    status: transcript.status,
    entries: transcript.model.entries,
    now: props.now,
    retryHint: wake.state === EPodWake.Asleep ? WAKE_RETRY_HINT : WAKE_RETRY_HINT_WITH_KEY,
  })
  const model = modelWithAttentionFailure({
    model: transcript.model,
    attention: attention.attention,
    working: props.working,
  })

  const contentWidth =
    props.sidebar === null
      ? props.width
      : Math.max(MIN_TRANSCRIPT_WIDTH, props.width - sidebarWidth())

  const sidebarShells = useMemo(() => shells.rows.filter(isDrawerShellRunning), [shells.rows])
  const selectedShell = useMemo(() => shells.selected, [shells.selected])
  const railMarks = useRailMarks({
    prompts: transcript.prompts,
    entries: transcript.model.entries,
    events: transcript.rawEvents,
  })
  const railed = railMarks.length > 0
  const spawns = useMemo(
    () =>
      spawnItemsOf({
        events: transcript.events,
        lifecycle: transcriptEventsOf(transcript.foldable, eventTypes),
      }),
    [transcript.events, transcript.foldable],
  )
  const dock = useMemo(() => spawnDockOf({ items: spawns }), [spawns])

  const openTaskCallIds = useMemo(
    () => openTaskCallIdsOf(transcript.view?.mcpTasks ?? []),
    [transcript.view],
  )

  const shellCards = useMemo(
    () => shellCardsOf({ events: transcript.rawEvents.filter((event) => event.depth === 0) }),
    [transcript.rawEvents],
  )

  return (
    <KeyRegistryContext.Provider value={registry}>
      <box flexDirection="column" flexGrow={1} width={props.width}>
        <HeaderBar
          width={props.width}
          projectDirectory={props.header.repo}
          repoRoot={props.header.repo}
          diff={props.header.diff}
        />
        {archive.archived ? (
          <ArchivedBanner
            width={props.width}
            busy={archive.busy}
            sandboxRemoved={archive.sandboxRemoved}
            onUnarchive={archive.handleUnarchive}
          />
        ) : null}
        <box flexDirection="row" flexGrow={1} flexShrink={1} flexBasis={0} width={props.width}>
          <box
            flexDirection="column"
            flexGrow={1}
            flexShrink={1}
            flexBasis={0}
            width={contentWidth}
          >
            <box flexShrink={0} paddingLeft={2} paddingRight={2}>
              <text>
                <Spans
                  spans={[
                    { text: transcript.name ?? transcript.sessionId, fg: theme.body },
                    { text: BACK_HINT, fg: theme.hint },
                    ...(railed ? [{ text: RAIL_HINT, fg: theme.hint }] : []),
                    ...hints,
                  ]}
                />
              </text>
            </box>
            <Transcript
              model={model}
              width={contentWidth}
              now={props.now}
              cwd={props.cwd}
              turn={transcript.turn}
              sends={props.sends}
              pending={props.pending}
              marks={railMarks}
              onLoadThrough={transcript.loadThrough}
              onNearTop={() => void transcript.loadOlder()}
              cloudConnected={connection.cloudConnected}
              reconnecting={connection.reconnecting}
              disconnected={connection.disconnected}
              waking={connection.waking}
              podStart={podStart}
              waitingForSandbox={connection.waitingForSandbox}
              sandboxSince={connection.sandboxSince}
              stale={connection.stale}
              onReconnect={props.onReconnect}
              attention={attention.attention}
              {...(attention.handleRetry === null ? {} : { onRetry: attention.handleRetry })}
              {...(attention.handleDismiss === null
                ? {}
                : { onDismissFailure: attention.handleDismiss })}
              {...(attention.handleResume === null ? {} : { onResume: attention.handleResume })}
              onBeginSignIn={props.onBeginSignIn}
              spawns={spawns}
              events={transcript.rawEvents}
              docked={dock.docked}
              landedIds={dock.landedIds}
              shells={shellCards}
              openTaskCallIds={openTaskCallIds}
              onOpenAgent={props.onSelectSubagent}
            />
            {operator.state === null ? null : (
              <OperatorInputOverlay
                width={contentWidth}
                state={operator.state}
                editor={operator.editor}
                onChange={operator.handleChange}
                onPaste={operator.handlePaste}
                onSubmit={operator.handleSubmit}
                onOpenUrl={noop}
              />
            )}
            {rewind.state === null ? null : (
              <Rewind
                width={contentWidth}
                state={rewind.state}
                overlay
                onPick={rewind.handlePick}
                onDismiss={rewind.handleDismiss}
              />
            )}
            {props.replacing ? <ReplacePodConfirm width={contentWidth} /> : null}
            {menu.state === null ? null : (
              <SlashMenu width={contentWidth} state={menu.state} onSelect={props.onMenuSelect} />
            )}
            {props.speech.state.messageId === null ? null : (
              <SpeechPlayerLine
                state={props.speech.state}
                width={contentWidth}
                positionMs={props.speech.positionMs}
              />
            )}
            {archive.archived ? (
              <box flexShrink={0} paddingLeft={2} paddingRight={2}>
                <text fg={theme.hint}>{RESTORE_HINT}</text>
              </box>
            ) : (
              <ComposerPane
                draft={composer.draft}
                fileMenu={composer.fileMenu}
                highlights={composer.highlights}
                width={contentWidth}
                height={props.height}
                working={props.working}
                interrupting={false}
                focused={operator.state === null && !props.choosingModel && rewind.state === null}
                onCursorMoved={composer.handleCursorMoved}
              />
            )}
            <NoticeStack width={contentWidth} />
            <Footer
              width={contentWidth}
              model={props.footer.instruments.model ?? ''}
              layout={props.footer}
              context={props.footerContext}
              strip={props.footerStrip.state}
              onActivateItem={props.footerStrip.handleActivate}
            />
          </box>
          {props.sidebar === null ? null : (
            <Sidebar
              width={sidebarWidth()}
              model={props.sidebar}
              root={props.sidebarRoot}
              worktree={null}
              version={props.clientVersion}
              shells={sidebarShells}
              shellNow={props.paneNow}
              shellFold={props.shellFold}
              services={services.rows}
              serviceNow={props.paneNow}
              serviceFold={props.serviceFold}
              tasks={props.tasks.rows}
              taskNow={props.paneNow}
              onStopTask={props.tasks.handleStop}
              context={props.context.section}
              onOpenShell={shells.handleOpen}
              onOpenService={services.handleOpen}
              onSelectSubagent={props.onSelectSubagent}
              onOpenTeammate={props.onOpenTeammate}
            />
          )}
        </box>
        <ChatOverlays
          width={props.width}
          now={props.paneNow}
          shells={shells}
          runningShells={sidebarShells}
          selectedShell={selectedShell}
          services={services}
          context={props.context}
          openUrl={props.openUrl}
          onShellKill={props.onShellKill}
        />
      </box>
    </KeyRegistryContext.Provider>
  )
}
