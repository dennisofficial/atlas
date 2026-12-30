import { REAUTH_REQUIRED_CODE } from '@dltech/atlas-wire/web'
import { describe, expect, it } from 'bun:test'

import type { IdentityConfirmationMethods } from '../../account/identity-confirmation'

import {
  createRevealConfirmation,
  ERevealConfirmationStage,
  identityCodeComplete,
  identityCodeOf,
  type RevealConfirmationDeps,
} from '../reveal-confirmation'

class Refusal extends Error {
  constructor(readonly code: string) {
    super('the server refused')
  }
}

const reauthError = () => new Refusal(REAUTH_REQUIRED_CODE)

const methodsOf = (
  overrides: Partial<IdentityConfirmationMethods> = {},
): IdentityConfirmationMethods => ({
  password: false,
  emailCode: true,
  email: 'dennis@atlas.test',
  ...overrides,
})

const deferred = <T>() => {
  let resolve = (_value: T) => {}
  let reject = (_error: unknown) => {}
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept
    reject = fail
  })
  return { promise, resolve, reject }
}

const harnessOf = (overrides: Partial<RevealConfirmationDeps> = {}) => {
  const calls = {
    reveal: 0,
    sendEmailCode: 0,
    confirmPassword: [] as string[],
    confirmCode: [] as string[],
  }
  const deps: RevealConfirmationDeps = {
    reveal: async () => {
      calls.reveal += 1
      throw reauthError()
    },
    methods: async () => methodsOf(),
    sendEmailCode: async () => {
      calls.sendEmailCode += 1
    },
    confirmPassword: async (password) => {
      calls.confirmPassword.push(password)
    },
    confirmCode: async (code) => {
      calls.confirmCode.push(code)
    },
    refusalCodeOf: (error) => (error instanceof Refusal ? error.code : undefined),
    ...overrides,
  }
  return { deps, calls, controller: createRevealConfirmation(deps) }
}

const revealAfterReauth = (value: string) => {
  let attempts = 0
  return async () => {
    attempts += 1
    if (attempts === 1) throw reauthError()
    return value
  }
}

describe('identity code input', () => {
  it('keeps six digits and drops everything else', () => {
    expect(identityCodeOf('12a3 4567')).toBe('123456')
    expect(identityCodeOf('1234567')).toBe('123456')
    expect(identityCodeOf(' 12-34-56-')).toBe('123456')
    expect(identityCodeComplete('123456')).toBe(true)
    expect(identityCodeComplete('12345')).toBe(false)
  })
})

describe('createRevealConfirmation', () => {
  it('confirms a passwordless account with an emailed code', async () => {
    const { calls, controller } = harnessOf({ reveal: revealAfterReauth('s3cret') })
    await controller.toggle()
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Confirm)
    expect(controller.getState().methods).toEqual(methodsOf())
    expect(controller.getState().busy).toBe(false)
    await controller.sendCode()
    expect(calls.sendEmailCode).toBe(1)
    expect(controller.getState().codeSent).toBe(true)
    await controller.confirmCode('123456')
    expect(calls.confirmCode).toEqual(['123456'])
    expect(controller.getState().value).toBe('s3cret')
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Idle)
  })

  it('offers a password and an email code when both exist', async () => {
    const { calls, controller } = harnessOf({
      reveal: revealAfterReauth('s3cret'),
      methods: async () => methodsOf({ password: true }),
      confirmPassword: async (password) => {
        calls.confirmPassword.push(password)
        if (password !== 'right') throw new Error('Incorrect password')
      },
    })
    await controller.toggle()
    expect(controller.getState().methods).toEqual(methodsOf({ password: true }))
    await controller.confirmPassword('wrong')
    expect(controller.getState().failure).toBe('Incorrect password')
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Confirm)
    expect(controller.getState().value).toBe(null)
    await controller.confirmPassword('right')
    expect(calls.confirmPassword).toEqual(['wrong', 'right'])
    expect(controller.getState().value).toBe('s3cret')
    expect(controller.getState().failure).toBe('')
  })

  it('keeps the code field open on a wrong code', async () => {
    const { controller } = harnessOf({
      reveal: revealAfterReauth('s3cret'),
      confirmCode: async () => {
        throw new Error('That code is incorrect')
      },
    })
    await controller.toggle()
    await controller.sendCode()
    await controller.confirmCode('000000')
    expect(controller.getState().failure).toBe('That code is incorrect')
    expect(controller.getState().codeSent).toBe(true)
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Confirm)
    expect(controller.getState().value).toBe(null)
  })

  it('retries the reveal through the same original session client', async () => {
    let attempts = 0
    const revealed: string[] = []
    const { controller } = harnessOf({
      reveal: async () => {
        attempts += 1
        if (attempts === 1) throw reauthError()
        revealed.push('ok')
        return 's3cret'
      },
    })
    await controller.toggle()
    await controller.confirmCode('123456')
    expect(attempts).toBe(2)
    expect(revealed).toEqual(['ok'])
  })

  it('rejects a confirmation that finishes after cancel', async () => {
    const pending = deferred<void>()
    let reveals = 0
    const { controller } = harnessOf({
      reveal: async () => {
        reveals += 1
        if (reveals === 1) throw reauthError()
        return 's3cret'
      },
      confirmCode: () => pending.promise,
    })
    await controller.toggle()
    await controller.sendCode()
    const confirming = controller.confirmCode('123456')
    controller.cancel()
    pending.resolve()
    await confirming
    expect(reveals).toBe(1)
    expect(controller.getState().value).toBe(null)
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Idle)
    expect(controller.getState().failure).toBe('')
    expect(controller.getState().busy).toBe(false)
  })

  it('ignores a reveal that lands after cancel while the secret was loading', async () => {
    const pending = deferred<string>()
    const { controller } = harnessOf({ reveal: () => pending.promise })
    const revealing = controller.toggle()
    controller.cancel()
    pending.resolve('late value')
    await revealing
    expect(controller.getState().value).toBe(null)
    expect(controller.getState().busy).toBe(false)
  })

  it('reports when the account has no confirmation method', async () => {
    const { controller } = harnessOf({
      methods: async () => methodsOf({ emailCode: false }),
    })
    await controller.toggle()
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Idle)
    expect(controller.getState().failure).toBe('This account has no way to confirm it is you.')
  })

  it('reports a methods load failure and stays idle', async () => {
    const { controller } = harnessOf({
      methods: async () => {
        throw new Error('network down')
      },
    })
    await controller.toggle()
    expect(controller.getState().failure).toBe(
      'Your confirmation options could not be loaded. Try again.',
    )
    expect(controller.getState().busy).toBe(false)
  })

  it('shows the server cooldown message on a failed resend and recovers', async () => {
    let sends = 0
    const { controller } = harnessOf({
      reveal: revealAfterReauth('s3cret'),
      sendEmailCode: async () => {
        sends += 1
        if (sends === 2) throw new Error('Wait 60 seconds before resending')
      },
    })
    await controller.toggle()
    await controller.sendCode()
    await controller.sendCode()
    expect(controller.getState().failure).toBe('Wait 60 seconds before resending')
    expect(controller.getState().codeSent).toBe(true)
    await controller.confirmCode('123456')
    expect(controller.getState().value).toBe('s3cret')
  })

  it('does not submit an incomplete code or an empty password', async () => {
    const { calls, controller } = harnessOf({ reveal: revealAfterReauth('s3cret') })
    await controller.toggle()
    await controller.confirmCode('123')
    await controller.confirmPassword('')
    expect(calls.confirmCode).toEqual([])
    expect(calls.confirmPassword).toEqual([])
    expect(controller.getState().busy).toBe(false)
  })

  it('asks for no confirmation when only the message names the code', async () => {
    const { controller } = harnessOf({
      reveal: async () => {
        throw new Error(REAUTH_REQUIRED_CODE)
      },
    })
    await controller.toggle()
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Idle)
    expect(controller.getState().failure).toBe('The value could not be revealed. Try again.')
  })

  it('keeps file contents verbatim', async () => {
    const { controller } = harnessOf({ reveal: revealAfterReauth('line one\nline two\n') })
    await controller.toggle()
    await controller.confirmCode('123456')
    expect(controller.getState().value).toBe('line one\nline two\n')
  })

  it('hides a revealed value and returns to the idle panel', async () => {
    const { controller } = harnessOf({ reveal: revealAfterReauth('s3cret') })
    await controller.toggle()
    await controller.confirmCode('123456')
    await controller.toggle()
    expect(controller.getState().value).toBe(null)
    expect(controller.getState().stage).toBe(ERevealConfirmationStage.Idle)
  })

  it('notifies subscribers on every state change', async () => {
    const { controller } = harnessOf({ reveal: revealAfterReauth('s3cret') })
    let notifications = 0
    const unsubscribe = controller.subscribe(() => {
      notifications += 1
    })
    await controller.toggle()
    await controller.confirmCode('123456')
    unsubscribe()
    const seen = notifications
    await controller.toggle()
    expect(seen).toBeGreaterThan(0)
    expect(notifications).toBe(seen)
    expect(controller.getState().value).toBe(null)
  })
})
