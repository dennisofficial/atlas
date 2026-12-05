import type { SharedValue } from 'react-native-reanimated'

export interface IComposerDictation {
  active: boolean
  history: SharedValue<readonly number[]>
  onStart: () => void
  onStop: () => void
}

export const composerDictationOf = <TDictation extends { active: boolean }>({
  available,
  dictation,
}: {
  available: boolean
  dictation: TDictation
}): TDictation | undefined => (available || dictation.active ? dictation : undefined)
