'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  createIdentityConfirmationApi,
  EIdentityConfirmationMethod,
  identityCodeComplete,
  identityCodeOf,
  type IdentityConfirmationInput,
  type IdentityConfirmationMethods,
} from '@dltech/atlas-client/settings'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@dltech/atlas-ui/components/dialog'
import { Field, FieldError, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'

import { api } from '@/lib/api-client'

const identityConfirmation = createIdentityConfirmationApi({ api })

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message !== '' ? error.message : 'Could not confirm it’s you'

enum EConfirmationMode {
  Password = 'password',
  EmailCode = 'email-code',
}

const descriptionOf = (methods: IdentityConfirmationMethods | null): string => {
  if (methods === null) return 'Confirm it’s you to keep going. You stay signed in.'
  if (methods.password && methods.emailCode)
    return 'Confirm with your password or a code sent to your email. You stay signed in.'
  if (methods.emailCode) return 'Confirm with a code sent to your email. You stay signed in.'
  return 'Confirm with your password. You stay signed in.'
}

export function ReauthDialog({
  open,
  onOpenChange,
  onConfirmed,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirmed: () => void
}) {
  const [methods, setMethods] = useState<IdentityConfirmationMethods | null>(null)
  const [methodsError, setMethodsError] = useState<string | null>(null)
  const [mode, setMode] = useState<EConfirmationMode>(EConfirmationMode.Password)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)

  const clearSensitive = useCallback(() => {
    generation.current += 1
    setPassword('')
    setCode('')
    setCodeSent(false)
    setError(null)
    setBusy(false)
  }, [])

  const loadMethods = useCallback(() => {
    const current = (generation.current += 1)
    setMethods(null)
    setMethodsError(null)
    void identityConfirmation.methods().then(
      (loaded) => {
        if (current !== generation.current) return
        setMethods(loaded)
        setMode(loaded.password ? EConfirmationMode.Password : EConfirmationMode.EmailCode)
      },
      (failure) => {
        if (current !== generation.current) return
        setMethodsError(messageOf(failure))
      },
    )
  }, [])

  useEffect(() => {
    clearSensitive()
    if (!open) return
    loadMethods()
    return () => {
      generation.current += 1
    }
  }, [open, clearSensitive, loadMethods])

  const handleOpenChange = (next: boolean) => {
    if (!next) clearSensitive()
    onOpenChange(next)
  }

  const confirm = async (input: IdentityConfirmationInput) => {
    if (busy) return
    const current = generation.current
    setBusy(true)
    setError(null)
    try {
      await identityConfirmation.confirm(input)
      if (current !== generation.current) return
      handleOpenChange(false)
      onConfirmed()
    } catch (failure) {
      if (current !== generation.current) return
      setError(messageOf(failure))
    } finally {
      if (current === generation.current) setBusy(false)
    }
  }

  const handlePassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (password === '') return
    void confirm({ method: EIdentityConfirmationMethod.Password, password })
  }

  const handleCode = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!identityCodeComplete(code)) return
    void confirm({ method: EIdentityConfirmationMethod.EmailCode, code })
  }

  const handleSendCode = async () => {
    if (busy) return
    const current = generation.current
    setBusy(true)
    setError(null)
    try {
      await identityConfirmation.sendEmailCode()
      if (current !== generation.current) return
      setCodeSent(true)
    } catch (failure) {
      if (current !== generation.current) return
      setError(messageOf(failure))
    } finally {
      if (current === generation.current) setBusy(false)
    }
  }

  const showMode = (next: EConfirmationMode) => {
    setMode(next)
    setError(null)
    if (next === EConfirmationMode.Password) setCode('')
    else setPassword('')
  }

  const hasError = error !== null
  const hasPassword = methods?.password === true
  const hasEmailCode = methods?.emailCode === true
  const codeNotice = `${codeSent ? 'We sent' : 'We’ll email'} a six-digit code to ${methods?.email}.`

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm it’s you</DialogTitle>
          <DialogDescription>{descriptionOf(methods)}</DialogDescription>
        </DialogHeader>
        {methodsError !== null ? (
          <div className="flex flex-col gap-3">
            <p role="alert" className="text-xs text-destructive">
              {methodsError}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={loadMethods}>
              Try again
            </Button>
          </div>
        ) : methods === null ? (
          <p className="text-sm text-muted-foreground">Checking confirmation options…</p>
        ) : !hasPassword && !hasEmailCode ? (
          <p role="alert" className="text-xs text-destructive">
            No confirmation method is available for this account.
          </p>
        ) : mode === EConfirmationMode.Password && hasPassword ? (
          <form className="flex flex-col gap-3" onSubmit={handlePassword}>
            <Field data-invalid={hasError || undefined}>
              <FieldLabel htmlFor="reauth-password">Password</FieldLabel>
              <Input
                id="reauth-password"
                type="password"
                autoComplete="current-password"
                value={password}
                disabled={busy}
                aria-invalid={hasError || undefined}
                aria-describedby={hasError ? 'reauth-password-error' : undefined}
                onChange={(event) => setPassword(event.target.value)}
              />
              {hasError ? <FieldError id="reauth-password-error">{error}</FieldError> : null}
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleOpenChange(false)}
              >
                Cancel
              </Button>
              {hasEmailCode ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => showMode(EConfirmationMode.EmailCode)}
                >
                  Use email code instead
                </Button>
              ) : null}
              <Button type="submit" size="sm" disabled={busy || password === ''}>
                Confirm
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={handleCode}>
            <p className="text-sm text-muted-foreground">{codeNotice}</p>
            {codeSent ? (
              <Field data-invalid={hasError || undefined}>
                <FieldLabel htmlFor="reauth-code">Email code</FieldLabel>
                <Input
                  id="reauth-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  disabled={busy}
                  aria-invalid={hasError || undefined}
                  aria-describedby={hasError ? 'reauth-code-error' : undefined}
                  onChange={(event) => setCode(identityCodeOf(event.target.value))}
                />
                {hasError ? <FieldError id="reauth-code-error">{error}</FieldError> : null}
              </Field>
            ) : error !== null ? (
              <FieldError>{error}</FieldError>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleOpenChange(false)}
              >
                Cancel
              </Button>
              {hasPassword ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => showMode(EConfirmationMode.Password)}
                >
                  Use password instead
                </Button>
              ) : null}
              {codeSent ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSendCode()}
                >
                  Resend code
                </Button>
              ) : null}
              {codeSent ? (
                <Button type="submit" size="sm" disabled={busy || !identityCodeComplete(code)}>
                  Confirm
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSendCode()}
                >
                  Send code
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
