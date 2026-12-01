import { FileTypeIcon } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ContextChange } from '@dltech/atlas-session-details'
import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { useState } from 'react'
import { View } from 'react-native'

import { EDetailsDestination } from '../details-destination'
import { useOpenDetails } from '../use-open-details'
import { DetailsEmpty } from '../primitives/details-empty'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import {
  contextSectionOf,
  EContextSection,
  fileNameOf,
  refreshKeyOf,
  toggledOpenOf,
  visibleContextRowsOf,
} from './context-model'
import { usePublishContextRefreshKey } from './use-context-refresh-key'
import { useContextMirror } from './use-context-mirror'

const INDENT_PER_DEPTH = space(3)
const FILE_ICON_SIZE = 14

export const ContextSection = ({
  sessionId,
  changed,
  turnEnds,
}: {
  sessionId: string
  changed: ContextChange | undefined
  turnEnds: number
}) => {
  const openDetails = useOpenDetails()
  const refreshKey = refreshKeyOf({ changed, turnEnds })
  usePublishContextRefreshKey({ sessionId, refreshKey })
  const mirror = useContextMirror({ sessionId, refreshKey })
  const [open, setOpen] = useState<readonly string[]>([])
  const section = contextSectionOf(mirror)
  if (section === EContextSection.Hidden) return null
  if (section === EContextSection.Failed || mirror.files === undefined) {
    return (
      <DetailsSection title="Context">
        <DetailsEmpty text="Context unavailable" />
      </DetailsSection>
    )
  }
  const rows = visibleContextRowsOf({ files: mirror.files, open })
  const handleOpenFile = (path: string) =>
    openDetails({
      kind: EDetailsDestination.File,
      sessionId,
      path,
      title: fileNameOf(path),
    })
  const handleToggle = (path: string) => setOpen((held) => toggledOpenOf({ open: held, path }))
  return (
    <DetailsSection title="Context">
      {rows.map((row) => (
        <View key={row.path} style={{ paddingLeft: row.depth * INDENT_PER_DEPTH }}>
          <DetailsRow
            icon={row.isDirectory ? (row.expanded ? ChevronDown : ChevronRight) : undefined}
            leading={
              row.isDirectory ? undefined : <FileTypeIcon name={row.name} size={FILE_ICON_SIZE} />
            }
            title={row.name}
            drillIn={!row.isDirectory}
            onPress={
              row.isDirectory ? () => handleToggle(row.path) : () => handleOpenFile(row.path)
            }
          />
        </View>
      ))}
    </DetailsSection>
  )
}
