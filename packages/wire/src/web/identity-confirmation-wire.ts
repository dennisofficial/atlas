import { z } from 'zod'

export enum EIdentityConfirmationMethod {
  Password = 'password',
  EmailCode = 'email-code',
}

export const identityConfirmationMethodsSchema = z.strictObject({
  password: z.boolean(),
  emailCode: z.boolean(),
  email: z.string(),
})
export type IdentityConfirmationMethods = z.infer<typeof identityConfirmationMethodsSchema>

export const identityConfirmationMethodsInputSchema = z.strictObject({}).optional()

const identityConfirmationPasswordInputSchema = z.strictObject({
  method: z.literal(EIdentityConfirmationMethod.Password),
  password: z.string().min(1),
})

const identityConfirmationEmailCodeInputSchema = z.strictObject({
  method: z.literal(EIdentityConfirmationMethod.EmailCode),
  code: z.string().regex(/^\d{6}$/),
})

export const identityConfirmationInputSchema = z.discriminatedUnion('method', [
  identityConfirmationPasswordInputSchema,
  identityConfirmationEmailCodeInputSchema,
])
export type IdentityConfirmationInput = z.infer<typeof identityConfirmationInputSchema>

export const identityConfirmationSentSchema = z.strictObject({ sent: z.literal(true) })
export type IdentityConfirmationSent = z.infer<typeof identityConfirmationSentSchema>

export const identityConfirmationConfirmedSchema = z.strictObject({ confirmed: z.literal(true) })
export type IdentityConfirmationConfirmed = z.infer<typeof identityConfirmationConfirmedSchema>
