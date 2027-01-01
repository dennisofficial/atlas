import { useLocalSearchParams } from 'expo-router'

import { FactoryPromptScreen } from '../../../../../../factory/job/factory-prompt-screen'

export default function FactoryPromptRoute() {
  const { routineId } = useLocalSearchParams<{ routineId: string }>()
  return <FactoryPromptScreen routineId={routineId} />
}
