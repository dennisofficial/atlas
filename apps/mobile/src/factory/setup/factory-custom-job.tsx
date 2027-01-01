import {
  customJobRefusalOf,
  type FactorySetupDraft,
  withCustomJobAdded,
} from '@dltech/atlas-client/factory'
import { Button, EButtonSize, EButtonVariant, Card } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Plus } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { FieldRow } from '../../settings/field-row'
import { FormMessage } from '../../settings/form-message'

export const FactoryCustomJob = ({
  draft,
  onAdd,
}: {
  draft: FactorySetupDraft
  onAdd: (draft: FactorySetupDraft) => void
}) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [instructions, setInstructions] = useState('')
  const [tried, setTried] = useState(false)
  const refusal = customJobRefusalOf({ draft, name, instructions })

  const handleClose = () => {
    setOpen(false)
    setName('')
    setInstructions('')
    setTried(false)
  }

  const handleAdd = () => {
    if (refusal !== null) return setTried(true)
    onAdd(withCustomJobAdded({ draft, name, instructions }))
    handleClose()
  }

  if (!open) {
    return (
      <View style={styles.closed}>
        <Button
          label="Custom job"
          icon={Plus}
          variant={EButtonVariant.Ghost}
          size={EButtonSize.Sm}
          onPress={() => setOpen(true)}
        />
      </View>
    )
  }

  return (
    <Card style={styles.form}>
      <FieldRow label="Name" value={name} onChangeText={setName} maxLength={120} autoFocus />
      <FieldRow
        label="What the job should do"
        value={instructions}
        onChangeText={setInstructions}
        multiline
        maxLength={20_000}
      />
      {tried && refusal !== null ? (
        <View style={styles.message}>
          <FormMessage text={refusal} error />
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button label="Cancel" variant={EButtonVariant.Ghost} onPress={handleClose} />
        <Button label="Add job" variant={EButtonVariant.Outline} onPress={handleAdd} />
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  closed: {
    alignItems: 'flex-start',
  },
  form: {
    gap: 0,
    padding: 0,
  },
  message: {
    paddingHorizontal: space(3),
  },
  actions: {
    flexDirection: 'row',
    gap: space(2),
    justifyContent: 'flex-end',
    padding: space(4),
  },
})
