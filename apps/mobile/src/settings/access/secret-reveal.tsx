import {
  createAccessMemberApi,
  createIdentityConfirmationApi,
  createRevealConfirmation,
  EAccessMemberKind,
  EIdentityConfirmationMethod,
  ERevealConfirmationStage,
  identityCodeOf,
  scopeKeyOf,
  type AccessScope,
} from '@dltech/atlas-client/settings'
import { EFontFamily, ETextRole, Input, Text } from '@dltech/atlas-ui-native'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { ScrollView, View } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { ActionRow } from '../settings-parts'
import { AccessNote, accessStyles } from './access-parts'

export const SecretReveal = ({
  scope,
  name,
  kind = EAccessMemberKind.Secret,
  onEdit,
  onHidden,
}: {
  scope: AccessScope
  name: string
  kind?: EAccessMemberKind
  onEdit?: (value: string) => void
  onHidden?: () => void
}) => {
  const { api } = useAuth()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const controller = useMemo(() => {
    const confirmation = api === undefined ? undefined : createIdentityConfirmationApi({ api })
    return createRevealConfirmation({
      reveal: async () => {
        if (api === undefined) throw new Error('')
        const members = createAccessMemberApi({ api, scope })
        return kind === EAccessMemberKind.File
          ? members.revealFile(name)
          : members.revealSecret(name)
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
    })
  }, [api, scopeKeyOf(scope), name, kind])
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)

  useEffect(() => {
    if (state.stage === ERevealConfirmationStage.Idle) {
      setPassword('')
      setCode('')
    }
  }, [state.stage])

  useEffect(
    () => () => {
      controller.cancel()
    },
    [controller],
  )

  const handleReveal = () => {
    if (state.value !== null) onHidden?.()
    void controller.toggle()
  }
  const handleCancel = () => {
    controller.cancel()
    setPassword('')
    setCode('')
  }
  const handleEdit = () => {
    if (state.value !== null) onEdit?.(state.value)
  }
  return (
    <>
      {state.value !== null && kind === EAccessMemberKind.File ? (
        <ScrollView scrollsToTop={false} style={{ maxHeight: 160 }} nestedScrollEnabled>
          <Text family={EFontFamily.Mono} size={ETextRole.Sm} style={accessStyles.note} selectable>
            {state.value}
          </Text>
        </ScrollView>
      ) : (
        <AccessNote>{state.value ?? '••••••••••••'}</AccessNote>
      )}
      <ActionRow
        label={`${state.value === null ? 'Reveal' : 'Hide'} ${name}`}
        loading={state.busy}
        onPress={handleReveal}
      />
      {state.value !== null && onEdit !== undefined ? (
        <ActionRow label="Edit file" onPress={handleEdit} loading={state.busy} />
      ) : null}
      {state.stage === ERevealConfirmationStage.Confirm && state.methods !== null ? (
        <View style={accessStyles.field}>
          <AccessNote text="Confirm it’s you to reveal this value." />
          {state.methods.password ? (
            <>
              <Input
                accessibilityLabel="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="current-password"
                textContentType="password"
                editable={!state.busy}
              />
              <ActionRow
                label="Confirm with password"
                loading={state.busy}
                onPress={() => void controller.confirmPassword(password)}
              />
            </>
          ) : null}
          {state.methods.emailCode && !state.codeSent ? (
            <>
              <AccessNote text={`We can email a six-digit code to ${state.methods.email}.`} />
              <ActionRow
                label="Send email code"
                loading={state.busy}
                onPress={() => void controller.sendCode()}
              />
            </>
          ) : null}
          {state.methods.emailCode && state.codeSent ? (
            <>
              <AccessNote text={`Enter the six-digit code sent to ${state.methods.email}.`} />
              <Input
                accessibilityLabel="Email code"
                value={code}
                onChangeText={(text) => setCode(identityCodeOf(text))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                editable={!state.busy}
              />
              <ActionRow
                label="Confirm code"
                loading={state.busy}
                onPress={() => void controller.confirmCode(code)}
              />
              <ActionRow
                label="Resend code"
                loading={state.busy}
                onPress={() => void controller.sendCode()}
              />
            </>
          ) : null}
          <ActionRow label="Cancel confirmation" onPress={handleCancel} />
        </View>
      ) : null}
      {state.failure ? <AccessNote error>{state.failure}</AccessNote> : null}
    </>
  )
}
