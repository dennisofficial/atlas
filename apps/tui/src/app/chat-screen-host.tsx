import React, { useMemo, useRef, useState } from 'react'

import { AgentTranscriptScreen } from './agent-transcript'
import { useAgentMessage } from './use-agent-message'
import { useKeyHandlerStack } from './use-key-handler-stack'
import type { ChatScreenHostProps } from './chat-screen-host-props'
import { ChatScreen } from './chat-screen'
import { composerRestoreOf, type ComposerRestore } from './composer-restore'
import { useSessionConnection } from './use-session-connection'
import { usePendingRows } from './use-pending-rows'
import { useStagedMessages } from './staged-messages'
import { useOperatorInput } from './use-operator-input'
import { usePendingTakeBack } from './use-pending-take-back'
import { useRunAttention } from './use-run-attention'
import { useQuickStopRestore } from './use-quick-stop-restore'
import { useSessionArchive } from './use-session-archive'
import { useSessionAttachments } from './use-session-attachments'
import { useRewind } from './use-rewind'
import { useSessionComposer } from './use-session-composer'
import { useSessionSend } from './use-session-send'
import { useChatKeys } from './use-chat-keys'
import { useSessionChrome } from './use-session-chrome'
import { useChatPanes } from './use-chat-panes'
import { useSessionTranscript } from './use-session-transcript'
import { useSessionCommands } from './use-session-commands'
import { usePodRecovery } from './use-pod-recovery'
import { useTranscriptPanels } from './use-transcript-panels'
import { useToolPictureSession } from '../ui/use-tool-picture-session'
import { useAttachmentDownloadSession } from '../ui/use-attachment-download-session'
import { MIN_TRANSCRIPT_WIDTH } from '../ui/theme'
import { sidebarWidth } from '../ui/sidebar-width-store'
import { problemOf } from './app-next-support'
import { useSignInActions } from './mcp-sign-in/use-sign-in-actions'
import { useCommandRunner } from './use-command-runner'
import { useSpeechPlayer } from './use-speech-player'
import { latestFinishedReplyOf } from './speech/latest-reply'
import { ESettingId } from '@dltech/atlas-core'
import { speechRateSettingOf } from '@dltech/atlas-client/settings'
import { definitionOfSetting } from './settings-values'

export function ChatScreenHost(props: ChatScreenHostProps): React.ReactNode {
  const transcript = useSessionTranscript({
    client: props.client,
    sessionId: props.sessionId,
    title: props.title,
    now: props.now,
  })

  useToolPictureSession({ api: props.client.api, sessionId: props.sessionId })
  useAttachmentDownloadSession({ api: props.client.api, sessionId: props.sessionId })
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const contentWidth = sidebarOpen
    ? Math.max(MIN_TRANSCRIPT_WIDTH, props.width - sidebarWidth())
    : props.width
  const restoreText = useRef<ComposerRestore>(() => undefined)

  const staged = useStagedMessages({
    sessionId: props.sessionId,
    events: transcript.rawEvents,
    pending: transcript.pending,
    working: transcript.working,
    onRestore: (args) => restoreText.current(args),
  })
  const attachments = useSessionAttachments({
    api: props.client.api,
    sessionId: props.sessionId,
    onProblem: problemOf,
  })
  const send = useSessionSend({
    api: props.client.api,
    sessionId: props.sessionId,
    staged,
    onProblem: problemOf,
  })

  const composer = useSessionComposer({
    api: props.client.api,
    sessionId: props.sessionId,
    attachments,
    send,
    onProblem: problemOf,
    onSlashCommand: (text) => menu.handleSubmit(text),
  })

  restoreText.current = composerRestoreOf({
    tokens: composer.tokens,
    attachments,
    onProblem: problemOf,
  })

  const chrome = useSessionChrome({
    api: props.client.api,
    sessionId: props.sessionId,
    row: props.row,
    view: transcript.view,
    status: transcript.status,
    working: transcript.working,
    width: contentWidth,
    now: props.now,
    draft: composer.draft,
    openUrl: props.openUrl,
    onProblem: problemOf,
  })
  const actions = useCommandRunner({ api: props.client.api, sessionId: props.sessionId })
  const panes = useChatPanes({ props, transcript, chrome, actions })
  const signIn = useSignInActions({ api: props.client.api })
  const takeBack = usePendingTakeBack({
    api: props.client.api,
    sessionId: props.sessionId,
    pending: transcript.pending,
    foldable: transcript.foldable,
    draft: composer.draft,
    restore: (restored) => restoreText.current(restored),
    onProblem: problemOf,
  })

  const { request, connection } = useSessionConnection(transcript)

  const operator = useOperatorInput({
    api: props.client.api,
    sessionId: props.sessionId,
    request,
    events: transcript.foldable,
    sandboxWaking: connection.waking,
    onProblem: problemOf,
  })

  const attention = useRunAttention({
    api: props.client.api,
    sessionId: props.sessionId,
    events: transcript.events,
    foldable: transcript.foldable,
    live: transcript.liveSteps,
    working: transcript.working,
    connected: connection.cloudConnected,
    onProblem: problemOf,
  })

  const { wake, replace, replaceOffered } = usePodRecovery({
    api: props.client.api,
    sessionId: props.sessionId,
    live: connection.cloudConnected,
    status: transcript.status,
    entries: transcript.model.entries,
    now: props.now(),
    onProblem: problemOf,
  })

  const archive = useSessionArchive({
    api: props.client.api,
    sessionId: props.sessionId,
    archived: props.row?.archivedAt != null,
    onProblem: problemOf,
  })

  useQuickStopRestore({
    sessionId: props.sessionId,
    quickStops: transcript.quickStops,
    draft: composer.draft,
    attachments,
  })

  const rewind = useRewind({
    api: props.client.api,
    sessionId: props.sessionId,
    rawEvents: transcript.rawEvents,
    draft: composer.draft,
    attachments,
    onProblem: problemOf,
  })

  const panels = useTranscriptPanels({
    api: props.client.api,
    views: transcript.view?.pluginViews ?? {},
    events: transcript.foldable,
    openUrl: props.openUrl,
    onProblem: problemOf,
    onComplete: (name) => composer.draft.setValue(`/${name} `),
  })

  const commands = useSessionCommands({
    api: props.client.api,
    draft: composer.draft,
    onSubmit: composer.handleSubmit,
    sessionId: props.sessionId,
    cwd: props.cwd,
    onNew: props.onNew,
    onSessions: props.onBack,
    onQuit: props.onQuit,
    onModel: props.onModel,
    onRewind: rewind.handleOpen,
    onWake: wake.handleWake,
    onReplacePod: replace.handleOpen,
    onShells: panes.shells.handleToggle,
    onSkills: panels.skills.handleOpen,
    onMcp: panels.mcp.handleOpen,
    onArtifacts: panels.artifacts.handleOpen,
    onSettings: props.onSettings,
    onAuth: props.onAuth,
    onProblem: problemOf,
  })
  const menu = commands.menu

  const pending = usePendingRows({
    pending: transcript.pending,
    staged: staged.staged,
    refused: staged.refused,
    working: transcript.working,
    hiddenInboxIds: takeBack.hiddenInboxIds,
  })

  const latestReply = useMemo(
    () => latestFinishedReplyOf(transcript.model.entries),
    [transcript.model.entries],
  )
  const latestReplyRef = useRef(latestReply)
  latestReplyRef.current = latestReply
  const speech = useSpeechPlayer({
    api: props.client.api,
    resolution: props.settings.resolution,
    latestReply: () => latestReplyRef.current,
    onRateChange: (rate) => {
      const definition = definitionOfSetting(ESettingId.SpeechRate)
      if (definition === undefined) return
      void props.settings.write({ definition, value: speechRateSettingOf(rate) })
    },
    onProblem: problemOf,
  })

  const handleKey = useChatKeys({
    composer,
    handleTakeBack: takeBack.handleTakeBack,
    attention,
    wake,
    replace,
    replaceOffered,
    connection,
    operator,
    menu,
    rewind,
    panes,
    footerStrip: chrome.footerStrip,
    speech,
    working: transcript.working,
    onToggleSidebar: () => setSidebarOpen((open) => !open),
    onBack: props.onBack,
    onStop: send.handleStop,
  })

  const viewing = panes.crew.viewing
  const agent = useAgentMessage({ viewing, onSay: actions.say })

  useKeyHandlerStack({
    chat: handleKey,
    agent: agent.handleKey,
    panels: panels.handleKey,
    onKeys: props.onKeys,
  })

  if (viewing !== null) {
    return (
      <AgentTranscriptScreen
        client={props.client}
        sessionId={props.sessionId}
        agentId={viewing}
        name={panes.crew.rows.find((row) => row.id === viewing)?.name ?? viewing}
        width={props.width}
        cwd={props.cwd}
        now={props.now}
        backLabel={panes.crew.backLabel}
        message={agent.message}
        onBack={props.onBack}
        onOpenAgent={panes.crew.handleSelect}
      />
    )
  }

  return (
    <>
      <ChatScreen
        transcript={transcript}
        composer={composer}
        pending={pending}
        operator={operator}
        attention={attention}
        connection={connection}
        wake={wake}
        replacing={replace.confirming}
        archive={archive}
        width={props.width}
        height={props.height}
        cwd={props.cwd}
        now={props.now()}
        sends={send.sends}
        choosingModel={props.choosingModel}
        working={transcript.working}
        onReconnect={wake.handleWake}
        menu={menu}
        rewind={rewind}
        onMenuSelect={menu.handleSelectRow}
        sidebar={sidebarOpen ? panes.sidebar : null}
        sidebarRoot={panes.panes.repo ?? props.cwd}
        clientVersion={props.clientVersion}
        paneNow={panes.paneNow}
        shellFold={panes.shells.fold}
        serviceFold={panes.serviceFold}
        shells={panes.shells}
        services={panes.services}
        context={panes.context}
        openUrl={props.openUrl}
        {...signIn}
        onSelectSubagent={panes.crew.handleSelect}
        onOpenTeammate={props.onOpenSession}
        onShellKill={actions.killShell}
        header={chrome.header}
        footer={chrome.footer}
        footerContext={chrome.footerContext}
        footerStrip={chrome.footerStrip}
        speech={speech}
      />
      {panels.render(props.width)}
    </>
  )
}
