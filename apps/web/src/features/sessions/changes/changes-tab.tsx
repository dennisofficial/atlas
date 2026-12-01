'use client'

import { ChangesPanel, type ChangesLayout } from '@dltech/atlas-ui/ai/changes-panel'
import type { ChangedFile as ChangedFileEntry } from '@dltech/atlas-protocol'
import { GitCompareIcon } from 'lucide-react'
import { useCallback, useState } from 'react'

import { isSessionWorking } from '@/features/sessions/data/session-state'
import { useSessionPaneValue } from '@/features/sessions/panel/pane-value'
import { TabPlaceholder } from '@/features/threads/panel/tab-placeholder'

import { useCheckoutChoice } from '../checkouts/checkout-choice-context'
import { CheckoutSelect } from '../checkouts/checkout-select'
import { ESessionFileKind } from '../panel/context-viewer-state'
import { changedFilesOf } from './rows'
import { snapshotLabel } from './snapshot-age'
import type { CheckoutChanges } from './use-changes'
import { useOpenRequest } from './use-open-request'

export const CHANGES_SCOPE = 'branch'

const SCOPES = [{ id: CHANGES_SCOPE, label: 'All changes', detail: 'since the branch point' }]

function Notice(args: { title: string; description: string }) {
  return (
    <TabPlaceholder
      icon={<GitCompareIcon aria-hidden />}
      title={args.title}
      description={args.description}
    />
  )
}

function CheckoutSection(args: {
  checkout: CheckoutChanges
  layout: ChangesLayout
  onLayoutChange: (layout: ChangesLayout) => void
  selectedPath: string | undefined
  onSelectFile: (file: ChangedFileEntry) => void
}) {
  const { checkout } = args
  const files = changedFilesOf({ files: checkout.files, diffs: new Map() })
  const handleSelectFile = (path: string) => {
    const entry = checkout.files.find((candidate) => candidate.path === path)
    if (entry === undefined) return
    args.onSelectFile(entry)
  }
  return (
    <section data-changes-checkout={checkout.checkoutId} className="flex min-h-0 flex-col">
      <ChangesPanel
        files={files}
        scopes={SCOPES}
        scope={CHANGES_SCOPE}
        layout={args.layout}
        onLayoutChange={args.onLayoutChange}
        selectedPath={args.selectedPath}
        onSelectFile={handleSelectFile}
        hideActions
      />
    </section>
  )
}

export function ChangesTab() {
  const { sessionId, status, openRequest, requestOpen, consumeOpenRequest, fileViewer } =
    useSessionPaneValue()
  const { changes, options, selectedId, select } = useCheckoutChoice()
  const [layout, setLayout] = useState<ChangesLayout>('tree')
  const viewerOpen = fileViewer.open
  const openChangedFile = useCallback(
    (args: { checkoutId: string; file: ChangedFileEntry }) => {
      viewerOpen({ kind: ESessionFileKind.Changes, checkoutId: args.checkoutId, file: args.file })
    },
    [viewerOpen],
  )
  const scroller = useOpenRequest({
    sessionId,
    changes,
    options,
    selectedId,
    select,
    openChangedFile,
    openRequest,
    requestOpen,
    consumeOpenRequest,
  })

  if (changes.status === 'failed' && changes.unavailable) {
    return (
      <div data-changes-tab="unavailable">
        <Notice
          title="Change storage unavailable"
          description="The control plane has no bucket for changed file contents, so no diff can be read."
        />
      </div>
    )
  }
  if (changes.status === 'failed') {
    return (
      <div data-changes-tab="failed">
        <Notice title="Changes unavailable" description={changes.message} />
      </div>
    )
  }
  if (changes.status === 'loading') {
    return (
      <div data-changes-tab="loading" className="flex h-full p-4">
        <p role="status" className="text-sm text-muted-foreground">
          Loading changes…
        </p>
      </div>
    )
  }
  const shown =
    changes.checkouts.find((checkout) => checkout.checkoutId === selectedId) ?? changes.checkouts[0]
  const empty = shown === undefined || shown.files.length === 0
  if (empty && options.length < 2) {
    return (
      <div data-changes-tab="empty">
        <Notice
          title="No changes yet"
          description="The pod has snapshotted this session's checkout and it does not differ from the branch point."
        />
      </div>
    )
  }
  const live = status !== undefined && isSessionWorking(status)
  const target = fileViewer.target
  const active =
    target?.kind === ESessionFileKind.Changes && shown !== undefined
      ? target.checkoutId === shown.checkoutId
        ? target.file
        : undefined
      : undefined
  return (
    <div data-changes-tab={empty ? 'empty' : 'ready'} className="flex h-full min-h-0 flex-col">
      <div
        data-changes-snapshot
        className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-1.5 text-xs text-muted-foreground"
      >
        <span className="min-w-0 truncate">
          {shown === undefined
            ? null
            : snapshotLabel({ updatedAt: shown.updatedAt, live, now: Date.now() })}
        </span>
        <CheckoutSelect />
      </div>
      {shown === undefined || shown.files.length === 0 ? (
        <Notice
          title="No changes yet"
          description="The pod has snapshotted this session's checkout and it does not differ from the branch point."
        />
      ) : (
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
          <CheckoutSection
            checkout={shown}
            layout={layout}
            onLayoutChange={setLayout}
            selectedPath={active?.path}
            onSelectFile={(file) => {
              if (active?.path === file.path) {
                fileViewer.close()
                return
              }
              openChangedFile({ checkoutId: shown.checkoutId, file })
            }}
          />
        </div>
      )}
    </div>
  )
}
