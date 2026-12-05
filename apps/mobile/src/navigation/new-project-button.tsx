import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { router } from 'expo-router'
import { FolderPlus } from 'lucide-react-native'

import { NEW_PROJECT_ROUTE } from '../projects/new-project-flow'
import type { TabHeaderAction } from './header-options'

const handleNewProject = () => router.push(NEW_PROJECT_ROUTE)

export const NewProjectButton = () => (
  <Button
    label="New project"
    icon={FolderPlus}
    variant={EButtonVariant.Ghost}
    size={EButtonSize.IconLg}
    onPress={handleNewProject}
  />
)

export const NEW_PROJECT_HEADER_ACTION: TabHeaderAction = {
  key: 'new-project',
  item: {
    type: 'button',
    label: 'New project',
    icon: { type: 'sfSymbol', name: 'folder.badge.plus' },
    accessibilityLabel: 'New project',
    onPress: handleNewProject,
  },
  fallback: <NewProjectButton />,
}
