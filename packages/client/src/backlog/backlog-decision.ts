import type { BacklogDecision } from '@dltech/atlas-core'

export const decisionOptionsOf = ({
  options,
  recommended,
}: Pick<BacklogDecision, 'options' | 'recommended'>): readonly string[] => [
  ...options.filter((option) => option === recommended),
  ...options.filter((option) => option !== recommended),
]
