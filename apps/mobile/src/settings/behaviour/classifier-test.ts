import { type ClassifierTestLine } from '@dltech/atlas-client/settings'
import { useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export const useClassifierTest = (): {
  testing: boolean
  line: ClassifierTestLine | null
  run: () => Promise<void>
} => {
  const { api } = useAuth()
  const [testing, setTesting] = useState(false)
  const [line, setLine] = useState<ClassifierTestLine | null>(null)

  const run = async () => {
    if (api === undefined || testing) return
    setTesting(true)
    try {
      setLine(await api.classifier.test.mutate())
    } catch (error) {
      setLine({
        ok: false,
        fault: 'unreachable',
        detail: error instanceof Error ? error.message : 'Test failed',
      })
    } finally {
      setTesting(false)
    }
  }
  return { testing, line, run }
}
