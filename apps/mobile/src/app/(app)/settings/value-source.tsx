import { useLocalSearchParams } from 'expo-router'

import { ValueSourceSheet } from '../../../settings/value-source-sheet'

export default function ValueSourceScreen() {
  const { chain } = useLocalSearchParams<{ chain?: string }>()
  return <ValueSourceSheet chain={chain} />
}
