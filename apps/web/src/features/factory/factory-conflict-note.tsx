import { FACTORY_CHANGED_ELSEWHERE } from '@dltech/atlas-client/factory'

export function FactoryConflictNote() {
  return <p className="w-full text-xs text-warning">{FACTORY_CHANGED_ELSEWHERE}</p>
}
