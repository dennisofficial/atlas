'use client'

import { useMemo, useState } from 'react'

import {
  factoryConflictsOf,
  type FactorySetupDraft,
  factorySetupDraftOf,
  type FactorySetupHeld,
  heldFactoryEditOf,
  rebasedFactoryDraftOf,
} from '@dltech/atlas-client/factory'
import type { FactoryView } from '@dltech/atlas-protocol'

export function useFactorySetupDraft(view: FactoryView) {
  const fresh = useMemo(() => factorySetupDraftOf(view), [view])
  const [held, setHeld] = useState<FactorySetupHeld | null>(null)

  const edit = (change: (shown: FactorySetupDraft) => FactorySetupDraft) =>
    setHeld((current) => {
      const shown = rebasedFactoryDraftOf({ fresh, held: current })
      return heldFactoryEditOf({ fresh, held: current, next: change(shown) })
    })

  return {
    draft: rebasedFactoryDraftOf({ fresh, held }),
    conflicts: factoryConflictsOf({ fresh, held }),
    edit,
    reset: () => setHeld(null),
  }
}
