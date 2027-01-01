import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { kvJsonStore } from '../storage/kv-json-store'
import { recordVisit } from './visit-store'

const VISIT_DATABASE = 'atlas-factory'

export const useVisit = (scope: string): { since: string | null } | null => {
  const [visit, setVisit] = useState<{ scope: string; since: string | null } | null>(null)

  useFocusEffect(
    useCallback(() => {
      const store = kvJsonStore({ database: VISIT_DATABASE })
      void recordVisit({ store, scope, now: Date.now() }).then((since) =>
        setVisit((held) =>
          held !== null && held.scope === scope && held.since === since ? held : { scope, since },
        ),
      )
    }, [scope]),
  )

  return visit?.scope === scope ? visit : null
}
