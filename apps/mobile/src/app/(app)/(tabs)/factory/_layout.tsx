import { TabRootStack } from '../../../../navigation/tab-root-stack'

const PUSHED_SCREENS = [
  '[projectId]/index',
  '[projectId]/job/[routineId]',
  '[projectId]/runs',
  '[projectId]/prompt/[routineId]',
] as const

export default function FactoryLayout() {
  return <TabRootStack title="Factory" pushed={PUSHED_SCREENS} />
}
