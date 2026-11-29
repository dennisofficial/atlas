import { useLocalSearchParams } from 'expo-router'

import { ScopeSwitcherSheet } from '../../../settings/scope-switcher-sheet'

export default function ScopeSwitcherScreen() {
  const params = useLocalSearchParams<{ kind?: string; id?: string }>()
  return <ScopeSwitcherSheet params={params} />
}
