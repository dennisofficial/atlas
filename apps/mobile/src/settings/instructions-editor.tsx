import {
  canSaveInstructions,
  charCountOf,
  type TInstructionsDoc,
} from '@dltech/atlas-client/settings'
import { ETextRole, ETextTone, Input, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as Clipboard from 'expo-clipboard'
import { useNavigation, usePreventRemove } from 'expo-router'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { confirmAction } from './confirm-action'
import { FormMessage } from './form-message'
import { HeaderAction } from './header-action'
import { ActionRow, Section } from './settings-parts'

export const InstructionsEditor = ({
  doc,
  limit,
  onSave,
  inherited,
}: {
  doc: TInstructionsDoc
  limit: number
  onSave: (args: { text: string; baseRevision: number }) => Promise<TInstructionsDoc>
  inherited?: ReactNode
}) => {
  const [saved, setSaved] = useState(doc)
  const [text, setText] = useState(doc.text)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const navigation = useNavigation()
  const count = charCountOf({ length: text.length, limit })
  const dirty = text !== saved.text
  const canSave = canSaveInstructions({ dirty, length: text.length, limit, saving })

  usePreventRemove(dirty, ({ data }) => {
    confirmAction({
      title: 'Discard changes?',
      message: 'These instructions have unsaved changes.',
      confirmLabel: 'Discard',
      destructive: true,
      onConfirm: () => navigation.dispatch(data.action),
    })
  })

  const handleChange = (next: string) => {
    setText(next)
    setNotice(null)
  }

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    setFailure(null)
    setNotice(null)
    try {
      const next = await onSave({ text, baseRevision: saved.revision })
      setSaved(next)
      setText(next.text)
      setNotice('Instructions saved.')
    } catch {
      setFailure('The instructions could not be saved. Reload and try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleCopy = async () => {
    await Clipboard.setStringAsync(text)
    setNotice('Copied.')
  }

  return (
    <>
      <HeaderAction
        label="Save"
        accessibilityLabel="Save instructions"
        symbol="checkmark"
        disabled={!canSave}
        onPress={() => void handleSave()}
      />
      <Section
        title="Instructions"
        accessory={
          <Text size={ETextRole.Xs} tone={count.over ? ETextTone.Destructive : ETextTone.Muted}>
            {count.text}
          </Text>
        }
      >
        <View style={styles.editor}>
          <Input
            value={text}
            onChangeText={handleChange}
            multiline
            accessibilityLabel="Instructions"
            placeholder="Write what the agent should know in every thread."
            style={styles.input}
          />
        </View>
      </Section>
      {failure === null ? null : <FormMessage error text={failure} />}
      {notice === null ? null : <FormMessage text={notice} />}
      <Section>
        <ActionRow label="Copy instructions" onPress={() => void handleCopy()} />
      </Section>
      {inherited}
    </>
  )
}

const styles = StyleSheet.create({
  editor: {
    padding: space(3),
  },
  input: {
    minHeight: 240,
  },
})
