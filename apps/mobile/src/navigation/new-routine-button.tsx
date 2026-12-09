import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { router } from 'expo-router'
import { Plus } from 'lucide-react-native'

import { newRoutineRouteOf } from '../routines/routine-routes'
import type { TabHeaderAction } from './header-options'

export const handleNewRoutine = () => router.push(newRoutineRouteOf())

export const NewRoutineButton = () => (
  <Button
    label="New routine"
    icon={Plus}
    variant={EButtonVariant.Ghost}
    size={EButtonSize.IconLg}
    onPress={handleNewRoutine}
  />
)

export const NEW_ROUTINE_HEADER_ACTION: TabHeaderAction = {
  key: 'new-routine',
  item: {
    type: 'button',
    label: 'New routine',
    icon: { type: 'sfSymbol', name: 'plus' },
    accessibilityLabel: 'New routine',
    onPress: handleNewRoutine,
  },
  fallback: <NewRoutineButton />,
}
