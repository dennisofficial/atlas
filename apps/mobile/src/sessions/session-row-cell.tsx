import { memo } from 'react'

import { IndentGuides } from './indent-guides'
import type { ISessionEntry } from './session-groups'
import { SessionRow } from './session-row'
import { SessionRowMenu } from './session-row-menu'
import { SwipeableSessionRow } from './swipeable-session-row'

export type TArchiveRequest = { entry: ISessionEntry; archived: boolean }

export type TSessionRowCellProps = {
  entry: ISessionEntry
  depth: number
  surface: string
  now: number
  polled: boolean
  selected: boolean
  onOpen: (entry: ISessionEntry) => void
  onArchive: (request: TArchiveRequest) => void
  onRename: (entry: ISessionEntry) => void
  onDetails: (sessionId: string) => void
}

const SessionRowCellView = ({
  entry,
  depth,
  surface,
  now,
  polled,
  selected,
  onOpen,
  onArchive,
  onRename,
  onDetails,
}: TSessionRowCellProps) => {
  const archived = entry.archivedAt !== null
  const handlePress = () => onOpen(entry)
  const handleArchive = () => onArchive({ entry, archived: !archived })
  const handleDetails = () => onDetails(entry.id)
  const handleRename = () => onRename(entry)
  return (
    <IndentGuides depth={depth}>
      <SwipeableSessionRow surface={surface} archived={archived} onArchive={handleArchive}>
        <SessionRowMenu
          surface={surface}
          archived={archived}
          onArchive={handleArchive}
          onDetails={handleDetails}
          onRename={handleRename}
        >
          <SessionRow
            entry={entry}
            now={now}
            polled={polled}
            selected={selected}
            archived={archived}
            onPress={handlePress}
            onArchive={handleArchive}
            onDetails={handleDetails}
            onRename={handleRename}
          />
        </SessionRowMenu>
      </SwipeableSessionRow>
    </IndentGuides>
  )
}

export const SessionRowCell = memo(SessionRowCellView)
