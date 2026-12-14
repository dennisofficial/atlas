import { EAuthKind } from '../credentials/account'
import { ERunFailureKind } from '../events/run-failure'
import type { CredentialRepair } from './open-stop'

export enum ERepairAction {
  ReSignIn = 're-sign-in',
  ReplaceKey = 'replace-key',
  SwapAccount = 'swap-account',
  SwapModel = 'swap-model',
  CheckAgain = 'check-again',
}

const SIGN_IN_REPAIRABLE: ReadonlySet<ERunFailureKind> = new Set([
  ERunFailureKind.Auth,
  ERunFailureKind.Delivery,
])

const KEY_REPAIRABLE: ReadonlySet<ERunFailureKind> = new Set([
  ERunFailureKind.Auth,
  ERunFailureKind.MissingCredential,
  ERunFailureKind.Delivery,
])

const MODEL_SWAPPABLE: ReadonlySet<ERunFailureKind> = new Set([
  ERunFailureKind.Auth,
  ERunFailureKind.Quota,
  ERunFailureKind.MissingCredential,
])

export function repairActionsOf(args: {
  repair: CredentialRepair
  accountKind: EAuthKind | null
  otherAccountsOfProvider: number
}): readonly ERepairAction[] {
  const { repair } = args
  const actions: ERepairAction[] = []
  if (args.accountKind === EAuthKind.Oauth && SIGN_IN_REPAIRABLE.has(repair.kind)) {
    actions.push(ERepairAction.ReSignIn)
  }
  if (args.accountKind === EAuthKind.ApiKey && KEY_REPAIRABLE.has(repair.kind)) {
    actions.push(ERepairAction.ReplaceKey)
  }
  if (args.otherAccountsOfProvider > 0) actions.push(ERepairAction.SwapAccount)
  if (repair.main && MODEL_SWAPPABLE.has(repair.kind)) actions.push(ERepairAction.SwapModel)
  if (repair.resetAt !== null) actions.push(ERepairAction.CheckAgain)
  return actions
}
