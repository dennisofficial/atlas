import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { kvJsonStore } from '../storage/kv-json-store'
import { recordFactoryVisit } from './factory-visit-store'

const VISIT_DATABASE = 'atlas-factory'

export const useFactoryVisit = (scope: string): { since: string | null } | null => {
  const [visit, setVisit] = useState<{ scope: string; since: string | null } | null>(null)

  useFocusEffect(
    useCallback(() => {
      const store = kvJsonStore({ database: VISIT_DATABASE })
      void recordFactoryVisit({ store, scope, now: Date.now() }).then((since) =>
        setVisit((held) =>
          held !== null && held.scope === scope && held.since === since ? held : { scope, since },
        ),
      )
    }, [scope]),
  )

  return visit?.scope === scope ? visit : null
}
