import {
  EIdentityConfirmationMethod,
  type IdentityConfirmationInput,
  type IdentityConfirmationMethods,
} from '@dltech/atlas-wire/web'

export { EIdentityConfirmationMethod }
export type { IdentityConfirmationInput, IdentityConfirmationMethods }

export type IdentityConfirmationTransport = {
  identityConfirmation: {
    methods: { query: () => Promise<IdentityConfirmationMethods> }
    sendEmailCode: { mutate: () => Promise<unknown> }
    confirm: { mutate: (input: IdentityConfirmationInput) => Promise<unknown> }
  }
}

export type IdentityConfirmationApi = {
  methods: () => Promise<IdentityConfirmationMethods>
  sendEmailCode: () => Promise<void>
  confirm: (input: IdentityConfirmationInput) => Promise<void>
}

export function createIdentityConfirmationApi({
  api,
}: {
  api: IdentityConfirmationTransport
}): IdentityConfirmationApi {
  return {
    methods: () => api.identityConfirmation.methods.query(),
    sendEmailCode: async () => {
      await api.identityConfirmation.sendEmailCode.mutate()
    },
    confirm: async (input) => {
      await api.identityConfirmation.confirm.mutate(input)
    },
  }
}
