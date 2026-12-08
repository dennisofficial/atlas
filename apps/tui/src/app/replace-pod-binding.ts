import { EKeyGroup, EKeyLayer, type KeyBinding } from '../ui/keys'

export const replacePodBindingsOf = (args: {
  offered: boolean
  draftIsEmpty: () => boolean
  onOpen: () => void
}): readonly KeyBinding[] => {
  if (!args.offered) return []
  return [
    {
      chord: 'R',
      hint: 'replace pod',
      describe: 'start a new pod for this session',
      group: EKeyGroup.Turn,
      layer: EKeyLayer.Global,
      run: () => {
        if (!args.draftIsEmpty()) return false
        args.onOpen()
        return true
      },
    },
  ]
}
