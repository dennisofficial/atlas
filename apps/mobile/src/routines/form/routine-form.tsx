import {
  ROUTINE_PUBLISHER_LABEL,
  ROUTINE_PUBLISHER_NOTE,
  ROUTINE_PUBLISHER_OPTIONS,
  type RoutineField,
} from '@dltech/atlas-client/routines'

import { ConflictNote } from '../../routine-parts/conflict-note'
import { FieldRow } from '../../settings/field-row'
import { ChoiceRow } from '../../settings/choice-row'
import { FormMessage } from '../../settings/form-message'
import { Row, Section } from '../../settings/settings-parts'
import { formStyles } from './form-styles'
import { ERoutineFormMode, useRoutineForm } from './routine-form-provider'
import { RoutineModelSection } from './routine-model-section'
import { RoutineScheduleSection } from './routine-schedule-section'

const PROMPT_NOTE =
  "The prompt is sent as the session's first message, unchanged. You and the agent both edit routines, and either side's changes show up here."

export const RoutineForm = ({ failure }: { failure: string | null }) => {
  const { mode, draft, conflicts, patch, projects } = useRoutineForm()
  if (draft === null) return null
  const projectOptions = projects.map((project) => ({ value: project.id, label: project.name }))
  const projectName =
    projects.find((project) => project.id === draft.projectId)?.name ?? draft.projectId
  const noteOf = (...fields: RoutineField[]) =>
    fields.some((field) => conflicts.has(field)) ? <ConflictNote /> : null

  return (
    <>
      {failure === null ? null : <FormMessage error text={failure} />}
      <Section
        title="Routine"
        description="A saved prompt on a schedule. Each run is a fresh session, on this project."
      >
        <FieldRow
          label="Name"
          placeholder="Morning triage"
          value={draft.name}
          onChangeText={(name) => patch({ name })}
          maxLength={120}
        />
        {noteOf('name')}
        {mode === ERoutineFormMode.Edit ? (
          <Row label="Project" value={projectName} />
        ) : (
          <ChoiceRow
            label="Project"
            value={draft.projectId}
            options={projectOptions}
            onChange={(projectId) => patch({ projectId })}
          />
        )}
        <ChoiceRow
          label={ROUTINE_PUBLISHER_LABEL}
          detail={ROUTINE_PUBLISHER_NOTE}
          value={draft.publisher}
          options={ROUTINE_PUBLISHER_OPTIONS}
          onChange={(publisher) => patch({ publisher })}
        />
        {noteOf('publisher')}
      </Section>
      <RoutineScheduleSection draft={draft} patch={patch} />
      {noteOf('when', 'timezone', 'once')}
      <RoutineModelSection model={draft.model} patch={patch} />
      {noteOf('model')}
      <Section title="Prompt" description={PROMPT_NOTE}>
        <FieldRow
          label="Prompt"
          placeholder="What should the agent do on each run?"
          value={draft.prompt}
          onChangeText={(prompt) => patch({ prompt })}
          multiline
          maxLength={20_000}
          style={formStyles.prompt}
        />
        {noteOf('prompt')}
      </Section>
    </>
  )
}
