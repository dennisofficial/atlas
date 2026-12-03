import { peerFamilyOf } from '@dltech/atlas-core'
import { SidebarMenuItem } from '@dltech/atlas-ui/components/sidebar'
import type { WireThread } from '@dltech/atlas-wire/web'

import type { RowView } from './row-status'
import { TeammateList } from './shell-teammate-folder'
import { ThreadFamilyProvider } from './shell-thread-family'
import { ThreadRowBody } from './shell-thread-row-body'
import { mainThreadsOf, type SessionNode, type ShellSessionNode } from './thread-partition'

export interface ThreadRowProps {
  session: ShellSessionNode
  projectName: string
  activeThreadId: string | null
}

const teammateParentsOf = (session: SessionNode): ReadonlyMap<string, WireThread> =>
  new Map(
    peerFamilyOf({ root: session, childrenOf: (node) => node.teammates }).map(
      ({ member, parent }) => [member.mainThread.id, parent.mainThread],
    ),
  )

function teammateViewsOf(session: ShellSessionNode): ReadonlyMap<string, RowView> {
  const views = new Map<string, RowView>()
  const visit = (node: ShellSessionNode) => {
    for (const child of node.teammates) {
      const { view }: ShellSessionNode = child
      if (view !== undefined) views.set(child.mainThread.id, view)
      visit(child)
    }
  }
  visit(session)
  return views
}

export function ThreadRow(props: ThreadRowProps) {
  return (
    <ThreadFamilyProvider threads={mainThreadsOf([props.session])}>
      <SidebarMenuItem>
        <ThreadNodeRow {...props} />
      </SidebarMenuItem>
    </ThreadFamilyProvider>
  )
}

export function ThreadNodeRow({
  session,
  projectName,
  activeThreadId,
  parent,
}: ThreadRowProps & { parent?: WireThread | undefined }) {
  const teammates = mainThreadsOf(session.teammates)
  const thread = session.mainThread
  return (
    <>
      <ThreadRowBody
        thread={thread}
        projectName={projectName}
        active={thread.id === activeThreadId}
        parent={parent}
        teammates={teammates}
        view={session.view}
        teammateViews={teammateViewsOf(session)}
        listedNaming={session.naming ?? false}
        teammateParents={teammateParentsOf(session)}
        collapsed={teammates.length === 0}
      />
      {teammates.length > 0 ? (
        <div className="group-data-[collapsible=icon]:hidden">
          <TeammateList
            sessions={session.teammates}
            parent={thread}
            projectName={projectName}
            activeThreadId={activeThreadId}
          />
        </div>
      ) : null}
    </>
  )
}
