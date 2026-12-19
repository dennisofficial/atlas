import { sdkReferencePages } from './reference-entries'
import type { ReferenceGroupProse } from './reference-prose-types'

export const referenceGroups: readonly ReferenceGroupProse[] = sdkReferencePages.flatMap(
  (page) => page.groups,
)
