import { detailsOf, type ApiClient } from '@dltech/atlas-api-router'
import {
  createAccessMemberApi,
  createIdentityConfirmationApi,
  createRevealConfirmation,
  EAccessMemberKind,
  EIdentityConfirmationMethod,
  type AccessScope,
  type RevealConfirmation,
} from '@dltech/atlas-client/settings'

export const secretRevealConfirmationOf = ({
  api,
  scope,
  name,
  kind,
}: {
  api: ApiClient | undefined
  scope: AccessScope
  name: string
  kind: EAccessMemberKind
}): RevealConfirmation => {
  const confirmation = api === undefined ? undefined : createIdentityConfirmationApi({ api })
  return createRevealConfirmation({
    reveal: async () => {
      if (api === undefined) throw new Error('')
      const members = createAccessMemberApi({ api, scope })
      return kind === EAccessMemberKind.File ? members.revealFile(name) : members.revealSecret(name)
    },
    methods: async () => {
      if (confirmation === undefined) throw new Error('')
      return confirmation.methods()
    },
    sendEmailCode: async () => {
      if (confirmation === undefined) throw new Error('')
      await confirmation.sendEmailCode()
    },
    confirmPassword: async (value) => {
      if (confirmation === undefined) throw new Error('')
      await confirmation.confirm({
        method: EIdentityConfirmationMethod.Password,
        password: value,
      })
    },
    confirmCode: async (value) => {
      if (confirmation === undefined) throw new Error('')
      await confirmation.confirm({ method: EIdentityConfirmationMethod.EmailCode, code: value })
    },
    refusalCodeOf: (error) => detailsOf(error)?.code,
  })
}
