import { TabRootStack } from '../../../../navigation/tab-root-stack'

const PUSHED_SCREENS = ['[routineId]'] as const

export default function RoutinesLayout() {
  return <TabRootStack title="Routines" pushed={PUSHED_SCREENS} />
}
