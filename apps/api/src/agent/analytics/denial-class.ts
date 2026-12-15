import type { RecordEvent } from '@dltech/atlas-core'
import { reasonClassOf } from '@dltech/atlas-observability'

type Denial = Pick<Extract<RecordEvent, { type: 'tool-denied' }>, 'reason' | 'interrupted'>

export const denialClassOf = (denial: Denial): string => {
  if (denial.interrupted === true) return 'interrupted'
  const head = denial.reason.trim().toLowerCase()
  if (head.startsWith('atlas stopped this call before it ran:')) return 'classifier'
  if (/^the .+ hook failed:/.test(head)) return 'hook-failed'
  if (
    head.startsWith('atlas is delivering this pull request') ||
    head.startsWith('atlas delivers pull request events')
  )
    return 'github-pr-watch'
  if (
    head.startsWith('atlas is already delivering this workflow run') ||
    head.startsWith('do not watch runs from bash')
  )
    return 'github-run-watch'
  return reasonClassOf(denial.reason)
}
