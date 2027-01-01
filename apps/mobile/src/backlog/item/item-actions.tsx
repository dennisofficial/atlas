import { backlogActionsOf, sessionToOpenOf } from '@dltech/atlas-client/backlog'
import type { BacklogItemView } from '@dltech/atlas-protocol'
import { router } from 'expo-router'
import { useState } from 'react'

import { sessionRouteOf } from '../../routines/routine-routes'
import { confirmDestructive } from '../../settings/confirm'
import { ActionRow, EActionTone, Section } from '../../settings/settings-parts'
import type { BacklogApi } from '../backlog-api'
import { dropInputOf, reopenInputOf, talkLabelOf } from './backlog-item-words'
import { ItemMessageField } from './item-message-field'
import { EBacklogItemAction, useBacklogItemActions } from './use-backlog-item-actions'

enum EItemField {
  Talk = 'talk',
  Drop = 'drop',
}

const handleOpenSession = (sessionId: string) => router.push(sessionRouteOf({ sessionId }))

export const ItemActions = ({
  item,
  client,
  reload,
}: {
  item: BacklogItemView
  client: BacklogApi | null
  reload: () => void
}) => {
  const { running, run } = useBacklogItemActions({ client, reload })
  const [field, setField] = useState<EItemField | null>(null)
  const { projectId, number } = item
  const key = { projectId, number }
  const actions = backlogActionsOf(item)
  const sessionId = sessionToOpenOf(item)

  const toggleField = (next: EItemField) => setField((held) => (held === next ? null : next))

  const handleTalk = () => {
    if (sessionId === undefined) toggleField(EItemField.Talk)
    else handleOpenSession(sessionId)
  }

  const handleSendFirstMessage = async (text: string) => {
    const outcome = await run({
      action: EBacklogItemAction.Talk,
      title: `Could not talk about #${number}`,
      send: (api) => api.talk({ ...key, text }),
    })
    if (outcome?.ok !== true || !('sessionId' in outcome)) return
    setField(null)
    handleOpenSession(outcome.sessionId)
  }

  const handleStart = async () => {
    const outcome = await run({
      action: EBacklogItemAction.Start,
      title: `Could not start #${number}`,
      send: (api) => api.start(key),
    })
    if (outcome?.ok === true && 'sessionId' in outcome) handleOpenSession(outcome.sessionId)
  }

  const handleDrop = async (reason: string) => {
    const input = dropInputOf({ key, reason })
    if (input === undefined) return
    const outcome = await run({
      action: EBacklogItemAction.Drop,
      title: `Could not drop #${number}`,
      send: (api) => api.update(input),
    })
    if (outcome?.ok === true) setField(null)
  }

  const handleReopen = () =>
    void run({
      action: EBacklogItemAction.Reopen,
      title: `Could not reopen #${number}`,
      send: (api) => api.update(reopenInputOf(key)),
    })

  const handleRelease = () =>
    confirmDestructive({
      title: `Release #${number}?`,
      message: 'Its session loses the claim. Another session can then take the item.',
      confirmLabel: 'Release',
      onConfirm: () =>
        void run({
          action: EBacklogItemAction.Release,
          title: `Could not release #${number}`,
          send: (api) => api.release(key),
        }),
    })

  return (
    <Section title="Actions">
      <ActionRow label={talkLabelOf(item)} onPress={handleTalk} />
      {field === EItemField.Talk && sessionId === undefined ? (
        <ItemMessageField
          label="First message to a new session"
          placeholder="What do you want to say?"
          submitLabel="Send"
          sending={running === EBacklogItemAction.Talk}
          onSubmit={(text) => void handleSendFirstMessage(text)}
        />
      ) : null}
      {actions.start ? (
        <ActionRow
          label="Start a session on it"
          loading={running === EBacklogItemAction.Start}
          onPress={() => void handleStart()}
        />
      ) : null}
      {actions.release ? (
        <ActionRow
          label="Release from its session"
          loading={running === EBacklogItemAction.Release}
          onPress={handleRelease}
        />
      ) : null}
      {actions.reopen ? (
        <ActionRow
          label="Reopen item"
          loading={running === EBacklogItemAction.Reopen}
          onPress={handleReopen}
        />
      ) : null}
      {actions.drop ? (
        <ActionRow
          label="Drop item"
          tone={EActionTone.Destructive}
          onPress={() => toggleField(EItemField.Drop)}
        />
      ) : null}
      {actions.drop && field === EItemField.Drop ? (
        <ItemMessageField
          label="Reason to drop this item"
          placeholder="Why drop it?"
          submitLabel="Drop item"
          destructive
          sending={running === EBacklogItemAction.Drop}
          onSubmit={(reason) => void handleDrop(reason)}
        />
      ) : null}
    </Section>
  )
}
