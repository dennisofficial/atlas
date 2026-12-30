import { describe, expect, it } from 'bun:test'

import {
  EAccessMemberKind,
  EAccessScope,
  ERevealConfirmationStage,
} from '@dltech/atlas-client/settings'

import { answered, apiAnswering, refused } from '../../../auth/__tests__/api-answers-fixture'
import { secretRevealConfirmationOf } from '../secret-reveal-confirmation'

const METHODS = { password: false, emailCode: true, email: 'dennis@atlas.test' }

const revealAnswering = (reply: () => Response) =>
  secretRevealConfirmationOf({
    api: apiAnswering({
      'secrets.reveal': reply,
      'identityConfirmation.methods': () => answered(METHODS),
      'identityConfirmation.confirm': () => answered({ confirmed: true }),
    }),
    scope: { kind: EAccessScope.Personal },
    name: 'API_KEY',
    kind: EAccessMemberKind.Secret,
  })

const reauthRefusal = () =>
  refused({ status: 403, message: 'reworded by the API', code: 'REAUTH_REQUIRED' })

describe('secretRevealConfirmationOf', () => {
  it('shows the value when the API answers it', async () => {
    const controller = revealAnswering(() => answered({ value: 's3cret' }))

    await controller.toggle()

    expect(controller.getState().value).toBe('s3cret')
  })

  it('asks for a confirmation when the API wants one, then reveals', async () => {
    let confirmed = false
    const controller = revealAnswering(() =>
      confirmed ? answered({ value: 's3cret' }) : reauthRefusal(),
    )

    await controller.toggle()
    expect(controller.getState()).toMatchObject({
      stage: ERevealConfirmationStage.Confirm,
      methods: METHODS,
      failure: '',
    })

    confirmed = true
    await controller.confirmCode('123456')
    expect(controller.getState().value).toBe('s3cret')
  })

  it('reports any other refusal without asking for a confirmation', async () => {
    const controller = revealAnswering(() =>
      refused({ status: 404, message: 'REAUTH_REQUIRED', code: 'NOT_FOUND' }),
    )

    await controller.toggle()

    expect(controller.getState()).toMatchObject({
      stage: ERevealConfirmationStage.Idle,
      failure: 'The value could not be revealed. Try again.',
    })
  })
})
