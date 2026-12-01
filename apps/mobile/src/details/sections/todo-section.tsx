import { EPlanStatus, type PlanTask } from '@dltech/atlas-core'
import { ETextTone } from '@dltech/atlas-ui-native'
import { useState } from 'react'

import { DetailsRow } from '../primitives/details-row'
import { DetailsRowsToggle } from '../primitives/details-rows-toggle'
import { DetailsSection } from '../primitives/details-section'
import { TodoGlyph } from './todo-glyph'
import { todoFoldLabelOf, todoViewOf } from './todo-model'

export const TodoSection = ({ tasks }: { tasks: readonly PlanTask[] }) => {
  const [expanded, setExpanded] = useState(false)
  if (tasks.length === 0) return null
  const { title, rows, hidden } = todoViewOf({ tasks, expanded })
  const handleToggle = () => setExpanded((held) => !held)
  return (
    <DetailsSection title={title}>
      {hidden > 0 ? (
        <DetailsRowsToggle
          label={todoFoldLabelOf({ hidden, expanded })}
          expanded={expanded}
          onPress={handleToggle}
        />
      ) : null}
      {rows.map((row) => (
        <DetailsRow
          key={row.key}
          leading={<TodoGlyph status={row.status} />}
          title={row.label}
          tone={row.status === EPlanStatus.Pending ? ETextTone.Muted : ETextTone.Foreground}
        />
      ))}
    </DetailsSection>
  )
}
