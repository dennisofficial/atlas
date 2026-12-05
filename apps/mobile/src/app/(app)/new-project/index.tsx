import {
  canCreateProject,
  EProjectSettingsSection,
  projectNameOf,
  projectSaveBodyOf,
  type ProjectSubmission,
  submitProject,
} from '@dltech/atlas-client/settings'
import { Button, EButtonSize, EButtonVariant, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { type Href, router, Stack } from 'expo-router'
import { useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { useAuth } from '../../../auth/auth-provider'
import { newProjectExitOf, unsavedValuesMessageOf } from '../../../projects/new-project-flow'
import { NewProjectForm } from '../../../projects/new-project-form'
import { useNewProject } from '../../../projects/new-project-provider'
import { newSessionRouteOf } from '../../../projects/project-routes'
import { useModalDismissLock } from '../../../projects/use-modal-dismiss-lock'
import { EResourceState } from '../../../settings/api-resource-state'
import { FormMessage } from '../../../settings/form-message'
import { HeaderAction } from '../../../settings/header-action'
import { IOS_PROJECT_SECTION_ROUTES } from '../../../settings/settings-routes'
import { ActionRow, Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

const projectAccessRouteOf = (id: string): Href =>
  IOS_PROJECT_SECTION_ROUTES[EProjectSettingsSection.Access]?.({ id }) ??
  `/project-settings/${encodeURIComponent(id)}/access`

const leaveNewProject = (target: Href | null) => {
  const exit = newProjectExitOf({ canGoBack: router.canGoBack(), target })
  if (!exit.back) {
    if (exit.target !== null) router.replace(exit.target)
    return
  }
  router.back()
  if (exit.target !== null) router.push(exit.target)
}

export default function NewProjectScreen() {
  const theme = useTheme()
  const { api } = useAuth()
  const { draft, projects, projectsState } = useNewProject()
  const progress = useRef<ProjectSubmission>({ projectId: null, remaining: [] })
  const inFlight = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [partial, setPartial] = useState(false)
  const created = progress.current.projectId !== null
  const canCreate =
    api !== undefined &&
    (created || projectsState === EResourceState.Ready) &&
    canCreateProject({ draft, projects, submission: progress.current, submitting })
  useModalDismissLock(submitting || created)

  const handleClose = () => {
    const projectId = progress.current.projectId
    leaveNewProject(projectId === null ? null : projectAccessRouteOf(projectId))
  }

  const handleCreate = async () => {
    if (api === undefined || !canCreate || inFlight.current) return
    inFlight.current = true
    setSubmitting(true)
    setFailure(null)
    try {
      if (progress.current.projectId === null) progress.current.remaining = draft.secrets
      await submitProject({
        body: projectSaveBodyOf({ draft, name: projectNameOf(draft) }),
        progress: progress.current,
        createProject: (body) => api.projects.create.mutate(body),
        putSecret: async (args) => {
          await api.projectResources.setSecret.mutate(args)
        },
      })
      const projectId = progress.current.projectId
      leaveNewProject(projectId === null ? null : newSessionRouteOf(projectId))
    } catch (error) {
      if (progress.current.projectId === null) setFailure(messageOf(error))
      else setPartial(true)
      inFlight.current = false
      setSubmitting(false)
    }
  }

  return (
    <SettingsScroll>
      <Stack.Screen
        options={
          Platform.OS === 'ios'
            ? {
                unstable_headerLeftItems: () => [
                  {
                    type: 'button',
                    label: 'Cancel',
                    accessibilityLabel: 'Cancel',
                    icon: { type: 'sfSymbol', name: 'xmark' },
                    onPress: handleClose,
                    disabled: submitting,
                  },
                ],
              }
            : {
                headerLeft: () => (
                  <Button
                    label="Cancel"
                    variant={EButtonVariant.Ghost}
                    size={EButtonSize.Sm}
                    disabled={submitting}
                    onPress={handleClose}
                  />
                ),
              }
        }
      />
      <HeaderAction
        label={created ? 'Retry' : 'Create'}
        accessibilityLabel={created ? 'Retry saving values' : 'Create project'}
        symbol="checkmark"
        disabled={!canCreate}
        onPress={() => void handleCreate()}
      />
      {submitting ? (
        <View style={styles.spinner}>
          <Spinner color={theme.primary} size={20} />
        </View>
      ) : null}
      <NewProjectForm locked={submitting || created} />
      {failure === null ? null : <FormMessage error text={failure} />}
      {partial ? (
        <>
          <FormMessage error text={unsavedValuesMessageOf(progress.current.remaining)} />
          <Section>
            <ActionRow label="Open secrets settings" onPress={handleClose} />
          </Section>
        </>
      ) : null}
    </SettingsScroll>
  )
}

const styles = StyleSheet.create({
  spinner: {
    alignItems: 'center',
  },
})
