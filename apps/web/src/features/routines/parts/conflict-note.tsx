import { CHANGED_ELSEWHERE } from '@dltech/atlas-client/routines'

export function ConflictNote() {
  return <p className="w-full text-xs text-warning">{CHANGED_ELSEWHERE}</p>
}
