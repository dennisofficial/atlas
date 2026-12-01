import { Global, Module } from '@nestjs/common'
import {
  IDENTITY_CONFIRMATIONS,
  IDENTITY_CONFIRMATION_EMAIL,
} from '../../../_core/ports/identity-confirmation'
import { authEmailSender } from './auth.server'
import { IdentityConfirmationRouter } from './identity-confirmation.router'
import { IdentityConfirmationService } from './identity-confirmation.service'

@Global()
@Module({
  providers: [
    IdentityConfirmationService,
    IdentityConfirmationRouter,
    { provide: IDENTITY_CONFIRMATIONS, useExisting: IdentityConfirmationService },
    { provide: IDENTITY_CONFIRMATION_EMAIL, useValue: authEmailSender },
  ],
  exports: [IDENTITY_CONFIRMATIONS, IdentityConfirmationService],
})
export class IdentityConfirmationModule {}
