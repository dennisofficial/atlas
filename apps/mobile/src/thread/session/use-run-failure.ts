import {
  EKeyDialogMode,
  accountKindOf,
  otherAccountsOf,
  repairActionSpecsOf,
  repairCardActionsOf,
  repairCardViewOf,
  repairProviderIdOf,
  retryTargetsOf,
  type RepairActionSpec,
} from '@dltech/atlas-client/settings'
import {
  ERunRemedy,
  ERepairAction,
  credentialRepairOf,
  providerLabelOf,
  repairActionsOf,
  toThreadId,
  type RecordEvent,
} from '@dltech/atlas-core'
import {
  activePendingOf,
  attentionKeyOf,
  runFailureViewOf,
  sessionAttentionOf,
  type PendingAction,
} from '@dltech/atlas-client/transcript'
import { useFocusEffect, router } from 'expo-router'
import { useCallback, useMemo, useRef, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { presentModelSheet } from '../../composer/model-sheet-request'
import { createProviderAccountsApi } from '../../settings/providers/accounts-api'
import { useApiResource } from '../../settings/use-api-resource'
import {
  failureCardOf,
  repairCardOf,
  type RemedyHandlers,
  type RunFailureCardModel,
} from './run-failure-card-model'
import type { SessionModelChoice } from './use-session-model-choice'

const COMPACT_TEXT = '/compact'

const openAgentOf =
  (sessionId: string) =>
  (agentId: string): void =>
    router.push(`/agents/${agentId}?sessionId=${sessionId}`)

const openProviders = (): void => router.push('/settings/providers')

export const useRunFailure = (args: {
  sessionId: string
  mainThreadId: string | undefined
  events: readonly RecordEvent[]
  working: boolean
  model: SessionModelChoice
  onNotice: (text: string) => void
  send: (message: { text: string; attachments: [] }) => Promise<boolean>
}): RunFailureCardModel | null => {
  const { sessionId, mainThreadId, events, working, model, onNotice, send } = args
  const { api } = useAuth()
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [repairing, setRepairing] = useState(false)
  const guard = useRef(false)

  const attention = useMemo(() => sessionAttentionOf({ events, working }), [events, working])
  const attentionKey =
    attention === null
      ? null
      : attentionKeyOf({ failureSeq: attention.failureSeq, runId: attention.runId })
  const pending = activePendingOf({ pending: pendingAction, key: attentionKey, working })

  const repair = useMemo(
    () =>
      mainThreadId === undefined
        ? null
        : credentialRepairOf({ mainThreadId: toThreadId(mainThreadId), events }),
    [mainThreadId, events],
  )
  const needsAccounts = attention !== null || repair !== null
  const accounts = useApiResource({
    load: async () => {
      if (api === undefined || !needsAccounts) return []
      return api.accounts.list.query()
    },
    deps: [api, needsAccounts],
  })
  const { reload } = accounts
  useFocusEffect(
    useCallback(() => {
      reload()
    }, [reload]),
  )
  const list = useMemo(() => accounts.data ?? [], [accounts.data])
  const account = repair === null ? undefined : list.find((item) => item.id === repair.accountId)
  const accountKind = account === undefined ? null : accountKindOf(account.kind)
  const specs = useMemo(() => {
    if (repair === null) return []
    const others = otherAccountsOf({
      accounts: list,
      providerId: repair.providerId,
      accountId: repair.accountId,
    })
    return repairActionSpecsOf({
      actions: repairActionsOf({ repair, accountKind, otherAccountsOfProvider: others.length }),
      otherAccounts: others,
    })
  }, [repair, list, accountKind])

  const retryTargets = useCallback(async (): Promise<boolean> => {
    if (api === undefined) return false
    const targets = repair === null ? [{ sessionId }] : retryTargetsOf({ repair, sessionId })
    try {
      for (const target of targets) await api.sessions.retry.mutate(target)
      return true
    } catch {
      onNotice('Retry failed. Try again.')
      return false
    }
  }, [api, repair, sessionId, onNotice])

  const handleRetry = useCallback(async () => {
    if (attentionKey === null || guard.current) return
    guard.current = true
    setPendingAction({ remedy: ERunRemedy.Retry, key: attentionKey })
    const retried = await retryTargets()
    guard.current = false
    if (!retried) setPendingAction(null)
  }, [attentionKey, retryTargets])

  const handleRepairRetry = useCallback(async () => {
    setRepairing(true)
    await retryTargets()
    setRepairing(false)
  }, [retryTargets])

  const handleSwitchModel = useCallback(
    (retry: () => void) =>
      presentModelSheet({
        models: model.models,
        selection: model.selection,
        onSelect: (selection) => {
          model.onSelect(selection)
          retry()
        },
      }),
    [model],
  )

  const handleSwapAccount = useCallback(
    async (spec: RepairActionSpec) => {
      const provider = repairProviderIdOf(repair?.providerId ?? null)
      if (api === undefined || provider === null || spec.accountId === undefined) return
      setRepairing(true)
      try {
        await createProviderAccountsApi(api).activate({ provider, accountId: spec.accountId })
        reload()
        await retryTargets()
      } catch {
        onNotice('The account could not be selected. Try again.')
      }
      setRepairing(false)
    },
    [api, repair, reload, retryTargets, onNotice],
  )

  const handleSelectRepair = useCallback(
    (spec: RepairActionSpec) => {
      const accountId = repair?.accountId ?? undefined
      const provider = repairProviderIdOf(repair?.providerId ?? null)
      switch (spec.action) {
        case ERepairAction.ReSignIn:
          if (accountId === undefined) return openProviders()
          return router.push({ pathname: '/settings/provider-account', params: { accountId } })
        case ERepairAction.ReplaceKey:
          if (accountId === undefined || provider === null) return openProviders()
          return router.push({
            pathname: '/settings/provider-key',
            params: { accountId, provider, mode: EKeyDialogMode.Replace },
          })
        case ERepairAction.SwapAccount:
          return void handleSwapAccount(spec)
        case ERepairAction.SwapModel:
          return handleSwitchModel(() => void handleRepairRetry())
        case ERepairAction.CheckAgain:
          return void handleRepairRetry()
      }
    },
    [repair, handleSwapAccount, handleSwitchModel, handleRepairRetry],
  )

  const handleFixCredential = useCallback(() => {
    const first = specs[0]
    if (first === undefined) return openProviders()
    handleSelectRepair(first)
  }, [specs, handleSelectRepair])

  return useMemo(() => {
    if (repair !== null) {
      return repairCardOf({
        view: repairCardViewOf({
          repair,
          providerLabel: providerLabelOf(repair.providerId ?? undefined),
          accountLabel: account?.label,
          accountKind,
          actions: specs,
        }),
        actions: repairCardActionsOf({ specs, accountKnown: accountKind !== null }),
        busy: repairing,
        handlers: {
          retry: () => void handleRepairRetry(),
          providers: openProviders,
          select: handleSelectRepair,
        },
      })
    }
    if (attention === null) return null
    const accountLabelOf = (accountId: string) => list.find((item) => item.id === accountId)?.label
    const handlers: RemedyHandlers = {
      retry: () => void handleRetry(),
      fixCredential: handleFixCredential,
      switchModel: () => handleSwitchModel(() => void handleRetry()),
      openAgent: openAgentOf(sessionId),
      compact: () => void send({ text: COMPACT_TEXT, attachments: [] }),
    }
    return failureCardOf({
      view: runFailureViewOf({ attention, accountLabelOf, pending }),
      agentId: attention.failure?.agent?.agentId,
      handlers,
    })
  }, [
    repair,
    account,
    accountKind,
    specs,
    repairing,
    attention,
    list,
    pending,
    handleRepairRetry,
    handleSelectRepair,
    handleRetry,
    handleFixCredential,
    handleSwitchModel,
    sessionId,
    send,
  ])
}
