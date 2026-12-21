import { EAuthKind, toAccountId, type Account, type EAuthProvider } from '../credentials/account'
import { providerSpec, reachableProviders } from '../credentials/providers'
import { EAccountChoice, chooseAccount, type AccountChoice } from '../credentials/selection'

export type ArtifactAiCredentialName = {
  provider: EAuthProvider
  kind?: EAuthKind | undefined
}

export type ArtifactAiActiveAccount = { provider: string; accountId: string }

const providerOf = (value: string): EAuthProvider | undefined =>
  reachableProviders().find((spec) => spec.provider === value)?.provider

const kindOf = (value: string): EAuthKind | undefined =>
  Object.values(EAuthKind).find((kind) => kind === value)

export function parseArtifactAiCredential(value: string): ArtifactAiCredentialName | undefined {
  const segments = value.split(':')
  if (segments.length > 2) return undefined
  const [providerText, kindText] = segments
  if (providerText === undefined) return undefined
  const provider = providerOf(providerText)
  if (provider === undefined) return undefined
  if (kindText === undefined) return { provider }
  const kind = kindOf(kindText)
  if (kind === undefined) return undefined
  if (!providerSpec(provider).kinds.includes(kind)) return undefined
  return { provider, kind }
}

export const sameArtifactAiCredentialName = (args: {
  left: ArtifactAiCredentialName
  right: ArtifactAiCredentialName
}): boolean => args.left.provider === args.right.provider && args.left.kind === args.right.kind

export function declaresArtifactAiName(args: {
  declared: readonly string[]
  name: ArtifactAiCredentialName
}): boolean {
  return args.declared.some((value) => {
    const parsed = parseArtifactAiCredential(value)
    return parsed !== undefined && sameArtifactAiCredentialName({ left: parsed, right: args.name })
  })
}

export function declaresArtifactAiCredentialKind(args: {
  declared: readonly string[]
  provider: EAuthProvider
  kind: EAuthKind
}): boolean {
  return args.declared.some((value) => {
    const parsed = parseArtifactAiCredential(value)
    if (parsed === undefined || parsed.provider !== args.provider) return false
    return parsed.kind === undefined || parsed.kind === args.kind
  })
}

export function chooseArtifactAiAccount(args: {
  accounts: readonly Account[]
  activeAccounts: readonly ArtifactAiActiveAccount[]
  name: ArtifactAiCredentialName
}): AccountChoice {
  const candidates =
    args.name.kind === undefined
      ? args.accounts
      : args.accounts.filter((account) => account.kind === args.name.kind)
  const active = args.activeAccounts.find((entry) => entry.provider === args.name.provider)
  return chooseAccount({
    accounts: candidates,
    provider: args.name.provider,
    ...(active === undefined ? {} : { preferred: toAccountId(active.accountId) }),
  })
}

export const isChosenAccount = (
  choice: AccountChoice,
): choice is { type: EAccountChoice.Chosen; account: Account } =>
  choice.type === EAccountChoice.Chosen
