import type { ThreadId } from '../events/ids'

export enum EModelPurpose {
  Turn = 'turn',
  Advisor = 'advisor',
  RotationBrief = 'rotation-brief',
  Summary = 'summary',
  Naming = 'naming',
  DiagramRepair = 'diagram-repair',
  Classifier = 'classifier',
  SkillSuggest = 'skill-suggest',
  QualityReview = 'quality-review',
  ImageGeneration = 'image-generation',
  Unspecified = 'unspecified',
}

export type ModelCallTag = {
  purpose: EModelPurpose
  threadId?: ThreadId | undefined
}
