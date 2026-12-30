import { REAUTH_REQUIRED_CODE } from '@dltech/atlas-wire/web'

import type { IdentityConfirmationMethods } from '../account/identity-confirmation'

import {
  acceptRevealRequest,
  beginRevealRequest,
  cancelRevealRequest,
  ERevealRequestStatus,
  revealRequestPending,
  type RevealRequest,
} from './reveal-request'

export enum ERevealConfirmationStage {
  Idle = 'idle',
  Confirm = 'confirm',
}

export type RevealConfirmationState = {
  value: string | null
  busy: boolean
  failure: string
  stage: ERevealConfirmationStage
  methods: IdentityConfirmationMethods | null
  codeSent: boolean
}

export type RevealConfirmationDeps = {
  reveal: () => Promise<string>
  methods: () => Promise<IdentityConfirmationMethods>
  sendEmailCode: () => Promise<void>
  confirmPassword: (password: string) => Promise<void>
  confirmCode: (code: string) => Promise<void>
  refusalCodeOf: (error: unknown) => unknown
}

const initialState = (): RevealConfirmationState => ({
  value: null,
  busy: false,
  failure: '',
  stage: ERevealConfirmationStage.Idle,
  methods: null,
  codeSent: false,
})

export const identityCodeOf = (text: string): string => text.replace(/\D/g, '').slice(0, 6)

export const identityCodeComplete = (code: string): boolean => /^\d{6}$/.test(code)

const failureTextOf = ({ error, fallback }: { error: unknown; fallback: string }): string =>
  error instanceof Error && error.message.length > 0 ? error.message : fallback

export const createRevealConfirmation = (deps: RevealConfirmationDeps) => {
  let state = initialState()
  let request: RevealRequest = { id: 0, status: ERevealRequestStatus.Cancelled }
  const listeners = new Set<() => void>()

  const publish = (next: Partial<RevealConfirmationState>) => {
    state = { ...state, ...next }
    for (const listener of listeners) listener()
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const getState = () => state
  const pending = (id: number) => revealRequestPending({ request, id })
  const begin = () => {
    request = beginRevealRequest(request)
    return request.id
  }
  const finish = (id: number) => {
    if (request.id === id && request.status !== ERevealRequestStatus.Cancelled)
      publish({ busy: false })
  }
  const accept = ({ id, value }: { id: number; value: string }) => {
    if (!pending(id)) return
    request = acceptRevealRequest({ request, id })
    publish({ value, stage: ERevealConfirmationStage.Idle, methods: null, codeSent: false })
  }
  const loadMethods = async (id: number) => {
    try {
      const methods = await deps.methods()
      if (!pending(id)) return
      if (!methods.password && !methods.emailCode) {
        publish({ failure: 'This account has no way to confirm it is you.' })
        return
      }
      publish({ stage: ERevealConfirmationStage.Confirm, methods, failure: '' })
    } catch {
      if (pending(id))
        publish({ failure: 'Your confirmation options could not be loaded. Try again.' })
    }
  }
  const toggle = async () => {
    if (state.busy) return
    if (state.value !== null) {
      publish(initialState())
      return
    }
    const id = begin()
    publish({ busy: true, failure: '', stage: ERevealConfirmationStage.Idle, methods: null })
    try {
      const revealed = await deps.reveal()
      accept({ id, value: revealed })
    } catch (error) {
      if (!pending(id)) return
      if (deps.refusalCodeOf(error) === REAUTH_REQUIRED_CODE) await loadMethods(id)
      else publish({ failure: 'The value could not be revealed. Try again.' })
    } finally {
      finish(id)
    }
  }
  const sendCode = async () => {
    if (state.busy || state.methods === null || !state.methods.emailCode) return
    const id = begin()
    publish({ busy: true, failure: '' })
    try {
      await deps.sendEmailCode()
      if (pending(id)) publish({ codeSent: true })
    } catch (error) {
      if (pending(id))
        publish({
          failure: failureTextOf({ error, fallback: 'The code could not be sent. Try again.' }),
        })
    } finally {
      finish(id)
    }
  }
  const confirmProof = async (run: () => Promise<void>) => {
    if (state.busy) return
    const id = begin()
    publish({ busy: true, failure: '' })
    try {
      await run()
      if (!pending(id)) return
      try {
        const revealed = await deps.reveal()
        accept({ id, value: revealed })
      } catch {
        if (pending(id)) publish({ failure: 'The value could not be revealed. Try again.' })
      }
    } catch (error) {
      if (pending(id))
        publish({ failure: failureTextOf({ error, fallback: 'Confirmation failed. Try again.' }) })
    } finally {
      finish(id)
    }
  }
  const confirmPassword = (password: string) => {
    if (state.busy || password === '') return Promise.resolve()
    return confirmProof(() => deps.confirmPassword(password))
  }
  const confirmCode = (code: string) => {
    if (state.busy || !identityCodeComplete(code)) return Promise.resolve()
    return confirmProof(() => deps.confirmCode(code))
  }
  const cancel = () => {
    request = cancelRevealRequest(request)
    publish({
      busy: false,
      failure: '',
      stage: ERevealConfirmationStage.Idle,
      methods: null,
      codeSent: false,
    })
  }
  return {
    getState,
    subscribe,
    toggle,
    sendCode,
    confirmPassword,
    confirmCode,
    cancel,
  }
}

export type RevealConfirmation = ReturnType<typeof createRevealConfirmation>
