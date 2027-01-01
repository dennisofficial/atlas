import { httpStatusOf } from '@dltech/atlas-api-router'

import type { AuthRefusal } from './session-client'

export type Guarded = <T>(run: () => Promise<T>) => Promise<T>

const authStatusOf = (failure: unknown): AuthRefusal | null => {
  const status = httpStatusOf(failure)
  return status === 401 || status === 403 ? status : null
}

export const guardedOf =
  (onAuthLost: (status: AuthRefusal) => void): Guarded =>
  async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run()
    } catch (failure) {
      const status = authStatusOf(failure)
      if (status !== null) onAuthLost(status)
      throw failure
    }
  }
