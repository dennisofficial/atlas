import React from 'react'

import type { Hint } from '../ui/hint-layout'
import { Services } from '../ui/components/services'
import { Shells } from '../ui/components/shells'
import type { ShellSnapshot } from '../ui/shells-model'
import { ContextViewerScreen } from './context-viewer-screen'
import type { ContextTreeControl } from './use-context-tree'
import type { ServicesDrawer } from './use-services-drawer'
import type { ShellsDrawer } from './use-shells-drawer'

const SERVICE_HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: 's', label: 'stop' },
  { key: 'r', label: 'restart' },
  { key: 'esc', label: 'close' },
]

const notDrawn = (): void => undefined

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
