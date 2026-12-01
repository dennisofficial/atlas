import type { PodShape } from '@dltech/atlas-session-details'

import type { TPodSizeMenu } from './pod-size-menu-model'

export enum EPodSizeTrigger {
  Chip = 'chip',
  Disk = 'disk',
}

export type TPodSizeMenuProps = {
  menu: TPodSizeMenu
  trigger: EPodSizeTrigger
  label: string
  disabled: boolean
  onShape: (shape: PodShape) => void
  onGrow: (diskGb: number) => void
}
