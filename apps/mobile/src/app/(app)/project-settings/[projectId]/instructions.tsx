import {
  ESettingsScopeKind,
  PROJECT_INHERITED_INSTRUCTIONS_DESCRIPTION,
  PROJECT_INSTRUCTIONS_DESCRIPTION,
  inheritedInstructionsOf,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import { EFontFamily, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { PROJECT_INSTRUCTION_CHAR_LIMIT } from '@dltech/atlas-wire/web'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { useAuth } from '../../../../auth/auth-provider'
import {
  loadInheritedGroup,
  loadProjectInstructions,
  saveProjectInstructions,
} from '../../../../project-settings/project-instructions-api'
import { InstructionsEditor } from '../../../../settings/instructions-editor'
import { loadPersonalInstructions } from '../../../../settings/instructions-api'
import { NavRow, Section, StatusRows } from '../../../../settings/settings-parts'
import { SettingsScroll } from '../../../../settings/settings-scroll'
import { useApiResource } from '../../../../settings/use-api-resource'

const routeOfScope = (scope: TSettingsScopeRef): Href => {
  if (scope.kind === ESettingsScopeKind.Group) {
    return `/group-settings/${encodeURIComponent(scope.groupId)}/instructions`
  }
  return '/settings/instructions'
}

export default function ProjectInstructionsScreen() {
  const { api } = useAuth()
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  const project = useApiResource({
    load: () =>
      api === undefined ? Promise.resolve(null) : loadProjectInstructions({ api, projectId }),
    deps: [api, projectId],
  })
  const personal = useApiResource({
    load: () => (api === undefined ? Promise.resolve(null) : loadPersonalInstructions({ api })),
    deps: [api],
  })
  const group = useApiResource({
    load: () =>
      api === undefined ? Promise.resolve(null) : loadInheritedGroup({ api, projectId }),
    deps: [api, projectId],
  })

  const handleSave = async ({ text }: { text: string; baseRevision: number }) => {
    if (api === undefined) throw new Error('The account is not signed in.')
    await saveProjectInstructions({ api, projectId, content: text })
    return { text, revision: 0 }
  }

  const layers = inheritedInstructionsOf({
    from: { scope: { kind: ESettingsScopeKind.Project, projectId }, page: 'instructions' },
    personal: personal.data?.text ?? '',
    group: group.data,
  })

  return (
    <SettingsScroll>
      <StatusRows
        state={project.state}
        onRetry={project.reload}
        failure="These instructions could not be loaded."
      />
      {project.data === null ? null : (
        <>
          <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
            {PROJECT_INSTRUCTIONS_DESCRIPTION}
          </Text>
          <InstructionsEditor
            doc={project.data}
            limit={PROJECT_INSTRUCTION_CHAR_LIMIT}
            onSave={handleSave}
            inherited={layers.map((layer) => (
              <Section key={layer.href} title={layer.label}>
                <View style={styles.inherited}>
                  <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
                    {PROJECT_INHERITED_INSTRUCTIONS_DESCRIPTION}
                  </Text>
                  <Text size={ETextRole.Sm} family={EFontFamily.Mono}>
                    {layer.text.trim()}
                  </Text>
                </View>
                <NavRow label="Edit" onPress={() => router.push(routeOfScope(layer.scope))} />
              </Section>
            ))}
          />
        </>
      )}
    </SettingsScroll>
  )
}

const styles = StyleSheet.create({
  inherited: {
    gap: space(2),
    paddingHorizontal: space(3),
    paddingVertical: space(2),
  },
})
