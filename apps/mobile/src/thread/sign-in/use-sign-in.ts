import { useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import type { SignInRow } from '../row-types'
import { beginSignIn } from './begin-sign-in'

export type SignInControl = {
  begun: boolean
  opening: boolean
  handleSignIn: () => void
}

export const useSignIn = (row: Pick<SignInRow, 'id' | 'sessionId' | 'subject'>): SignInControl => {
  const { api } = useAuth()
  const [begun, setBegun] = useState(false)
  const [opening, setOpening] = useState(false)

  const handleSignIn = () => {
    setBegun(true)
    setOpening(true)
    void beginSignIn({ api, row }).finally(() => setOpening(false))
  }

  return { begun, opening, handleSignIn }
}
