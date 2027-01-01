import type { BacklogItemDraft } from '@dltech/atlas-client/backlog'
import { BACKLOG_EVIDENCE_MAX, BACKLOG_PROBLEM_MAX, BACKLOG_TITLE_MAX } from '@dltech/atlas-core'
import type { Routine } from '@dltech/atlas-protocol'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

import { ChoiceRow } from '../../settings/choice-row'
import { FieldRow } from '../../settings/field-row'
import { Section } from '../../settings/settings-parts'
import { NO_ROUTINE_LABEL } from '../backlog-filter'

export const BacklogFields = ({
  draft,
  routines,
  editable,
  onChange,
}: {
  draft: BacklogItemDraft
  routines: readonly Pick<Routine, 'routineId' | 'name'>[]
  editable: boolean
  onChange: (changes: Partial<BacklogItemDraft>) => void
}) => (
  <>
    <Section>
      <FieldRow
        label="Title"
        placeholder="One line that names the problem"
        value={draft.title}
        onChangeText={(title) => onChange({ title })}
        maxLength={BACKLOG_TITLE_MAX}
        editable={editable}
        multiline
      />
      <FieldRow
        label="What is wrong"
        placeholder="What happens, and what should happen"
        value={draft.problem}
        onChangeText={(problem) => onChange({ problem })}
        maxLength={BACKLOG_PROBLEM_MAX}
        editable={editable}
        multiline
        style={styles.long}
      />
      <FieldRow
        label="Evidence"
        placeholder="Logs, files, links. Optional."
        value={draft.evidence}
        onChangeText={(evidence) => onChange({ evidence })}
        maxLength={BACKLOG_EVIDENCE_MAX}
        editable={editable}
        multiline
        style={styles.long}
      />
    </Section>
    {routines.length === 0 ? null : (
      <Section description="The runs of a routine see its items.">
        <ChoiceRow<string | null>
          label="Routine"
          value={draft.routineId}
          options={[
            { value: null, label: NO_ROUTINE_LABEL },
            ...routines.map(({ routineId, name }) => ({ value: routineId, label: name })),
          ]}
          onChange={(routineId) => onChange({ routineId })}
        />
      </Section>
    )}
  </>
)

const styles = StyleSheet.create({
  long: {
    minHeight: space(30),
  },
})
