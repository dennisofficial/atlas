import { Button, EButtonSize, EButtonVariant, Input } from '@dltech/atlas-ui-native'
import { EFontFamily, EFontWeight, fontFaceNames, space } from '@dltech/atlas-ui/tokens'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { useAutosave } from './use-autosave'
import { SaveStatus } from './save-status'
import { Section } from './settings-parts'

const SETUP_SCRIPT_DESCRIPTION =
  'Runs once per sandbox after the repository is cloned, before the agent starts.'

export const SetupScriptSection = ({
  saved,
  onSave,
}: {
  saved: string
  onSave: (script: string) => Promise<unknown>
}) => {
  const [script, setScript] = useState(saved)
  const { status, run } = useAutosave()
  const dirty = script !== saved

  const handleSave = () => void run(() => onSave(script))
  const handleDiscard = () => setScript(saved)

  return (
    <Section
      title="Setup script"
      description={SETUP_SCRIPT_DESCRIPTION}
      accessory={<SaveStatus status={status} />}
    >
      <View style={styles.editor}>
        <Input
          value={script}
          onChangeText={setScript}
          accessibilityLabel="Setup script"
          placeholder="#!/usr/bin/env bash"
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          style={styles.input}
        />
      </View>
      {dirty ? (
        <View style={styles.actions}>
          <Button
            label="Discard"
            variant={EButtonVariant.Ghost}
            size={EButtonSize.Sm}
            onPress={handleDiscard}
          />
          <Button label="Save" size={EButtonSize.Sm} onPress={handleSave} />
        </View>
      ) : null}
    </Section>
  )
}

const styles = StyleSheet.create({
  editor: {
    padding: space(3),
  },
  input: {
    fontFamily: fontFaceNames[EFontFamily.Mono][EFontWeight.Regular],
    fontSize: 13,
    minHeight: 128,
  },
  actions: {
    flexDirection: 'row',
    gap: space(2),
    justifyContent: 'flex-end',
    padding: space(3),
  },
})
