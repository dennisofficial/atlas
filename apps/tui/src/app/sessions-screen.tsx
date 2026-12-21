import React, { useEffect } from 'react'

import { ArchivedSessions } from '../ui/components/archived-sessions'
import { NoticeStack } from '../ui/components/notice-stack'
import { ProjectCommits } from '../ui/components/project-commits'
import { Threads } from '../ui/components/threads'
import type { SessionListControl } from './use-session-list'

export function SessionsScreen(props: {
  width: number
  list: SessionListControl
  now: number
  onDismiss: () => void
}): React.ReactNode {
  const { handleProjectsShown, handleTrackingShown, archived, commits } = props.list

  useEffect(() => {
    handleProjectsShown()
    handleTrackingShown()
  }, [handleProjectsShown, handleTrackingShown])

  return (
    <>
      <box flexGrow={1} />
      <Threads
        width={props.width}
        state={props.list.state}
        onPick={props.list.handlePick}
        onDismiss={props.onDismiss}
        onQueryChange={props.list.handleQuery}
        onInstallNotice={props.list.handleInstallNotice}
        onDismissNotice={props.list.handleDismissNotice}
      />
      {archived.open ? (
        <ArchivedSessions
          width={props.width}
          query={archived.query}
          scopeName={archived.scope?.name ?? null}
          rows={archived.rows}
          index={archived.index}
          loading={archived.loading}
          more={archived.more}
          failure={archived.failure}
          now={props.now}
          projectNameOf={props.list.projectNameOf}
          onQueryChange={archived.handleQuery}
          onPick={archived.handlePick}
          onMore={archived.handleMore}
          onRestore={archived.handleRestore}
          onToggleScope={archived.handleScope}
          onDismiss={archived.handleClose}
        />
      ) : null}
      {commits.open ? (
        <ProjectCommits
          width={props.width}
          projectName={commits.projectName}
          rows={commits.rows}
          index={commits.index}
          loading={commits.loading}
          compareUrl={commits.compareUrl}
          failure={commits.failure}
          onPick={commits.handlePick}
          onOpenAll={commits.handleOpenAll}
          onDismiss={commits.handleClose}
        />
      ) : null}
      <NoticeStack width={props.width} />
    </>
  )
}
