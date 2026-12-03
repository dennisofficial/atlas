import type { KeyEvent } from '@opentui/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { sortedDataEntries } from '@dltech/atlas-client/artifacts'

import type { ListPanelRow } from '../ui/components/list-panel'
import type { Hint } from '../ui/hint-layout'
import {
  ARTIFACT_KEY_HINTS,
  ARTIFACT_LIST_HINTS,
  artifactPanelEmptyOf,
  artifactPanelTitleOf,
  artifactRowsOf,
  dataRowsOf,
  EArtifactsEditorMode,
  EArtifactsStage,
} from './artifacts-panel-model'
import type { ArtifactDataRow, ArtifactRow, SessionApi } from './session-api'
import { useArtifactNamePrompt, type ArtifactNamePrompt } from './use-artifact-name-prompt'
import { useArtifactValueEditor, type ArtifactValueEditor } from './use-artifact-value-editor'
import { useOpenPanel, type OpenPanelControl } from './use-open-panel'

export type ArtifactsPanel = OpenPanelControl & {
  stage: EArtifactsStage
  rows: readonly ListPanelRow[]
  title: string
  empty: string
  hints: readonly Hint[]
  editor: ArtifactValueEditor
  name: ArtifactNamePrompt
  deleteTarget: string | null
  handlePick: (index: number) => void
  handleKey: (key: KeyEvent) => boolean
}

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

export function useArtifactsPanel(args: {
  api: SessionApi | null
  openUrl: (url: string) => void
  onProblem: (reason: string) => void
}): ArtifactsPanel {
  const [artifacts, setArtifacts] = useState<readonly ArtifactRow[]>([])
  const [entries, setEntries] = useState<readonly ArtifactDataRow[]>([])
  const [stage, setStage] = useState<EArtifactsStage>(EArtifactsStage.List)
  const [subdomain, setSubdomain] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const problem = useRef(args.onProblem)
  problem.current = args.onProblem
  const { api } = args
  const open = useOpenPanel()
  const opened = open.panel.open

  const reload = useCallback(() => setRefresh((count) => count + 1), [])
  const editor = useArtifactValueEditor({ api, subdomain, onSaved: reload })
  const name = useArtifactNamePrompt()

  useEffect(() => {
    if (!opened || api === null) return undefined

    let held = true
    void api.artifactList().then(
      (rows) => {
        if (held) setArtifacts(rows)
      },
      (failure: unknown) => {
        if (held) problem.current(`could not load the artifacts - ${messageOf(failure)}`)
      },
    )

    return () => {
      held = false
    }
  }, [api, opened])

  useEffect(() => {
    if (!opened || api === null || stage !== EArtifactsStage.Keys || subdomain === null)
      return undefined

    let held = true
    void api.artifactDataList({ subdomain }).then(
      (rows) => {
        if (held) setEntries(rows)
      },
      (failure: unknown) => {
        if (held) problem.current(`could not load the data keys - ${messageOf(failure)}`)
      },
    )

    return () => {
      held = false
    }
  }, [api, opened, refresh, stage, subdomain])

  const shown = useMemo(() => sortedDataEntries(entries), [entries])
  const rows = useMemo(
    () => (stage === EArtifactsStage.List ? artifactRowsOf(artifacts) : dataRowsOf(shown)),
    [artifacts, shown, stage],
  )
  const artifact = useMemo(
    () => artifacts.find((row) => row.subdomain === subdomain) ?? null,
    [artifacts, subdomain],
  )

  const openValue = useCallback(
    (key: string) => {
      if (api === null || subdomain === null) return
      void api.artifactDataGet({ subdomain, key }).then(
        (entry) => {
          if (entry === null) {
            problem.current(`there is no value under "${key}"`)
            return
          }
          editor.handleOpen({ mode: EArtifactsEditorMode.Edit, key, value: entry.value })
        },
        (failure: unknown) => problem.current(`could not load "${key}" - ${messageOf(failure)}`),
      )
    },
    [api, editor, subdomain],
  )

  const deleteKey = useCallback(
    (key: string) => {
      setDeleteTarget(null)
      if (api === null || subdomain === null) return
      void api
        .artifactDataDelete({ subdomain, key })
        .then(reload, (failure: unknown) =>
          problem.current(`could not delete "${key}" - ${messageOf(failure)}`),
        )
    },
    [api, reload, subdomain],
  )

  const backToList = useCallback(() => {
    setStage(EArtifactsStage.List)
    setSubdomain(null)
    setEntries([])
    open.handleIndex(0)
  }, [open])

  const handleOpen = useCallback(() => {
    setArtifacts([])
    setEntries([])
    setStage(EArtifactsStage.List)
    setSubdomain(null)
    setDeleteTarget(null)
    editor.handleClose()
    name.handleClose()
    open.handleOpen()
  }, [editor, name, open])

  const openArtifact = useCallback(() => {
    if (artifact !== null) args.openUrl(artifact.url)
  }, [args, artifact])

  const handlePick = useCallback(
    (index: number) => {
      if (stage === EArtifactsStage.List) {
        const picked = artifacts[index]
        if (picked === undefined) return
        setSubdomain(picked.subdomain)
        setEntries([])
        setStage(EArtifactsStage.Keys)
        open.handleIndex(0)
        return
      }
      const picked = shown[index]
      if (picked !== undefined) openValue(picked.key)
    },
    [artifacts, open, openValue, shown, stage],
  )

  const handleKey = useCallback(
    (key: KeyEvent): boolean => {
      if (!opened) return false

      if (editor.editor !== null) {
        if (key.name === 'escape') {
          key.preventDefault()
          editor.handleClose()
          return true
        }
        if (key.name === 'return' || key.name === 'enter') {
          key.preventDefault()
          editor.handleSave()
          return true
        }
        return true
      }

      if (name.open) {
        if (key.name === 'escape') {
          key.preventDefault()
          name.handleClose()
          return true
        }
        if (key.name === 'return' || key.name === 'enter') {
          key.preventDefault()
          const picked = name.handleSubmit()
          if (picked !== null) editor.handleOpen({ mode: EArtifactsEditorMode.New, key: picked })
        }
        return true
      }

      if (deleteTarget !== null) {
        if (key.name === 'y') {
          key.preventDefault()
          deleteKey(deleteTarget)
        }
        if (key.name === 'escape') {
          key.preventDefault()
          setDeleteTarget(null)
        }
        return true
      }

      if (key.name === 'escape') {
        key.preventDefault()
        if (stage === EArtifactsStage.Keys) backToList()
        else open.handleClose()
        return true
      }
      if (open.handleMove(key, rows.length)) return true
      if (key.name === 'return' || key.name === 'enter') {
        key.preventDefault()
        handlePick(open.panel.index)
        return true
      }
      if (key.name === 'o') {
        key.preventDefault()
        openArtifact()
        return true
      }
      if (stage === EArtifactsStage.Keys && key.name === 'd') {
        key.preventDefault()
        const picked = shown[open.panel.index]
        if (picked !== undefined) setDeleteTarget(picked.key)
        return true
      }
      if (stage === EArtifactsStage.Keys && key.name === 'n') {
        key.preventDefault()
        name.handleOpen()
        return true
      }
      return false
    },
    [
      backToList,
      deleteKey,
      deleteTarget,
      editor,
      handlePick,
      name,
      open,
      openArtifact,
      opened,
      rows.length,
      shown,
      stage,
    ],
  )

  return useMemo(
    () => ({
      ...open,
      handleOpen,
      stage,
      rows,
      title: artifactPanelTitleOf({ stage, artifact }),
      empty: artifactPanelEmptyOf(stage),
      hints: stage === EArtifactsStage.List ? ARTIFACT_LIST_HINTS : ARTIFACT_KEY_HINTS,
      editor,
      name,
      deleteTarget,
      handlePick,
      handleKey,
    }),
    [artifact, deleteTarget, editor, handleKey, handleOpen, handlePick, name, open, rows, stage],
  )
}
