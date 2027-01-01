import { EPublisher } from '@dltech/atlas-core'

export const ROUTINE_PUBLISHER_LABEL = 'Publishes as'

export const ROUTINE_PUBLISHER_NOTE =
  'Who authors the commits, pull requests and comments of each run. The Atlas bot needs its GitHub App on the repository.'

export const ROUTINE_PUBLISHER_OPTIONS: { value: EPublisher; label: string }[] = [
  { value: EPublisher.Operator, label: 'You' },
  { value: EPublisher.AtlasBot, label: 'Atlas bot' },
]

export const routinePublisherLabelOf = (publisher: EPublisher | undefined): string => {
  const chosen = ROUTINE_PUBLISHER_OPTIONS.find((option) => option.value === publisher)
  return chosen?.label ?? 'You'
}
