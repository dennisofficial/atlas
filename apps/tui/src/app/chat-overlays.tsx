import React from 'react'

import type { Hint } from '../ui/hint-layout'
import { OperatorInputOverlay } from '../ui/components/operator-input'
import { Rewind } from '../ui/components/rewind'
import { Services } from '../ui/components/services'
import { SpeechPlayerLine } from '../ui/components/speech-player-line'
import { Shells } from '../ui/components/shells'
import type { ShellSnapshot } from '../ui/shells-model'
import { ContextViewerScreen } from './context-viewer-screen'
import { ReplacePodConfirm } from './replace-pod-confirm'
import { SlashMenu } from './slash-menu-view'
import type { CommandMenu } from './use-command-menu'
import type { ContextTreeControl } from './use-context-tree'
import type { OperatorInputControl } from './use-operator-input'
import type { RewindControl } from './use-rewind'
import type { SpeechPlayerControl } from './use-speech-player'
import type { ServicesDrawer } from './use-services-drawer'
import type { ShellsDrawer } from './use-shells-drawer'

const SERVICE_HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: 's', label: 'stop' },
  { key: 'r', label: 'restart' },
  { key: 'esc', label: 'close' },
]

const notDrawn = (): void => undefined

export function ChatInputOverlays(props: {
  width: number
  operator: OperatorInputControl
  menu: CommandMenu
  rewind: RewindControl
  replacing: boolean
  speech: SpeechPlayerControl
}): React.ReactNode {
  const { operator, menu, rewind, speech, width } = props
  return (
    <>
      {operator.state === null ? null : (
        <OperatorInputOverlay
          width={width}
          state={operator.state}
          editor={operator.editor}
          onChange={operator.handleChange}
          onPaste={operator.handlePaste}
          onSubmit={operator.handleSubmit}
          onOpenUrl={notDrawn}
        />
      )}
      {rewind.state === null ? null : (
        <Rewind
          width={width}
          state={rewind.state}
          overlay
          onPick={rewind.handlePick}
          onDismiss={rewind.handleDismiss}
        />
      )}
      {props.replacing ? <ReplacePodConfirm width={width} /> : null}
      {menu.state === null ? null : (
        <SlashMenu width={width} state={menu.state} onSelect={menu.handleSelectRow} />
      )}
      {speech.state.messageId === null ? null : (
        <SpeechPlayerLine state={speech.state} width={width} positionMs={speech.positionMs} />
      )}
    </>
  )
}

export function ChatOverlays(props: {
  width: number
  now: number
  shells: ShellsDrawer
  runningShells: readonly ShellSnapshot[]
  selectedShell: ShellSnapshot | undefined
  services: ServicesDrawer
  context: ContextTreeControl
  openUrl: (url: string) => void
  onShellKill: (shellId: string) => void
}): React.ReactNode {
  const { shells, services, context } = props

  return (
    <>
      {shells.open ? (
        <Shells
          width={props.width}
          shells={props.runningShells}
          now={props.now}
          selected={props.selectedShell}
          output={shells.output}
          scroll={shells.scroll}
          overlay
          onKill={props.onShellKill}
          onDismiss={shells.handleDismiss}
        />
      ) : null}
      {services.open ? (
        <Services
          width={props.width}
          rows={services.rows}
          now={props.now}
          selected={services.selected}
          log={services.log}
          notice={services.notice}
          scroll={services.scroll}
          overlay
          hints={SERVICE_HINTS}
          onStart={notDrawn}
          onRestart={services.onRestart}
          onStop={services.onStop}
          onDismiss={services.handleDismiss}
        />
      ) : null}
      {context.viewer === null ? null : (
        <ContextViewerScreen
          width={props.width}
          path={context.viewer.path}
          loading={context.viewer.loading}
          content={context.viewer.content}
          openUrl={props.openUrl}
          onDismiss={context.handleDismiss}
          attachScroll={context.attachScroll}
        />
      )}
    </>
  )
}
