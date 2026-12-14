import { NEW_ROUTINE_HEADER_ACTION } from '../../../../navigation/new-routine-button'
import { TabRootStack } from '../../../../navigation/tab-root-stack'

const PUSHED_SCREENS = ['[routineId]'] as const

const ROUTINES_ACTIONS = [NEW_ROUTINE_HEADER_ACTION]

export default function RoutinesLayout() {
  return (
    <TabRootStack title="Routines" pushed={PUSHED_SCREENS} actions={ROUTINES_ACTIONS} searchable />
  )
}
