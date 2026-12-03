import React from 'react'

import { ListPanel } from '../ui/components/list-panel'
import { Panel } from '../ui/components/panel'
import { Spans } from '../ui/components/spans'
import { COMPOSER_NEWLINE_BINDINGS } from '../ui/composer-input-bindings'
import { fitHints, hintSpans } from '../ui/hint-layout'
import { theme } from '../ui/theme'
import {
  ARTIFACT_DELETE_HINTS,
  ARTIFACT_EDITOR_HINTS,
  ARTIFACT_KEY_NAME_HINTS,
  deletePromptOf,
  EArtifactsEditorMode,
} from './artifacts-panel-model'
import type { ArtifactsPanel } from './use-artifacts-panel'

const cellsOf = (width: number): number => Math.min(84, Math.max(40, width - 12))

function Hints(props: {
  hints: readonly { key: string; label: string }[]
  cells: number
}): React.ReactNode {
  return (
    <text>
      <Spans
        spans={hintSpans({
          hints: fitHints({ hints: props.hints, cells: props.cells - 4 }),
          keyColour: theme.meta,
        })}
      />
    </text>
  )
}

function Frame(props: {
  width: number
  label: string
  badge: string
  hints: readonly { key: string; label: string }[]
  children: React.ReactNode
}): React.ReactNode {
  const cells = cellsOf(props.width)

  return (
    <box
      position="absolute"
      top={2}
      left={0}
      right={0}
      bottom={2}
      zIndex={40}
      alignItems="center"
      justifyContent="center"
    >
      <Panel
        width={cells}
        fill={theme.panelBg}
        band={theme.panelBand}
        label={<text fg={theme.accent}>{` ${props.label} `}</text>}
        badge={<text fg={theme.meta}>{props.badge}</text>}
        footer={<Hints hints={props.hints} cells={cells} />}
      >
        {props.children}
      </Panel>
    </box>
  )
}

function ArtifactValueEditor(props: { width: number; panel: ArtifactsPanel }): React.ReactNode {
  const { editor, error, ref, handleChange } = props.panel.editor
  if (editor === null) return null

  return (
    <Frame
      width={props.width}
      label={editor.state.key}
      badge={editor.mode === EArtifactsEditorMode.New ? 'new value' : 'value'}
      hints={ARTIFACT_EDITOR_HINTS}
    >
      <box flexShrink={0}>
        <textarea
          ref={ref}
          initialValue={editor.state.draft}
          focused
          height={14}
          width="100%"
          wrapMode="word"
          textColor={theme.bright}
          cursorColor={theme.accent}
          placeholder="Enter a JSON value."
          placeholderColor={theme.hint}
          keyBindings={COMPOSER_NEWLINE_BINDINGS}
          onContentChange={handleChange}
        />
      </box>
      {error === null ? null : (
        <box height={1} flexShrink={0}>
          <text fg={theme.warn}>{error}</text>
        </box>
      )}
    </Frame>
  )
}

function ArtifactKeyName(props: { width: number; panel: ArtifactsPanel }): React.ReactNode {
  const { error, ref } = props.panel.name

  return (
    <Frame width={props.width} label="new key" badge="data" hints={ARTIFACT_KEY_NAME_HINTS}>
      <box flexShrink={0}>
        <textarea
          ref={ref}
          initialValue=""
          focused
          height={1}
          width="100%"
          textColor={theme.bright}
          cursorColor={theme.accent}
          placeholder="the key to store the value under"
          placeholderColor={theme.hint}
          keyBindings={COMPOSER_NEWLINE_BINDINGS}
        />
      </box>
      {error === null ? null : (
        <box height={1} flexShrink={0}>
          <text fg={theme.warn}>{error}</text>
        </box>
      )}
    </Frame>
  )
}

function ArtifactDeleteConfirm(props: {
  width: number
  panel: ArtifactsPanel
  target: string
}): React.ReactNode {
  return (
    <Frame width={props.width} label="delete" badge="data" hints={ARTIFACT_DELETE_HINTS}>
      <box height={1} flexShrink={0}>
        <text fg={theme.bright}>{deletePromptOf(props.target)}</text>
      </box>
    </Frame>
  )
}

export function ArtifactsPanelView(props: {
  width: number
  panel: ArtifactsPanel
}): React.ReactNode {
  const { panel } = props

  if (panel.editor.editor !== null) {
    return <ArtifactValueEditor width={props.width} panel={panel} />
  }

  if (panel.name.open) {
    return <ArtifactKeyName width={props.width} panel={panel} />
  }

  if (panel.deleteTarget !== null) {
    return <ArtifactDeleteConfirm width={props.width} panel={panel} target={panel.deleteTarget} />
  }

  return (
    <ListPanel
      title={panel.title}
      rows={panel.rows}
      index={panel.panel.index}
      width={props.width}
      empty={panel.empty}
      hints={panel.hints}
      onPick={panel.handlePick}
    />
  )
}
