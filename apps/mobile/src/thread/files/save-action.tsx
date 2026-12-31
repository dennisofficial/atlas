import { useState } from 'react'

import { DetailsAction } from '../../details/primitives/details-action'
import { saveFile, type TSaveResolver } from './save-file'

export const SaveAction = ({
  resolve,
  disabled = false,
}: {
  resolve: TSaveResolver
  disabled?: boolean
}) => {
  const [saving, setSaving] = useState(false)

  const handleSave = () => {
    setSaving(true)
    void saveFile(resolve).finally(() => setSaving(false))
  }

  return (
    <DetailsAction
      label={saving ? 'Saving…' : 'Save'}
      disabled={disabled || saving}
      onPress={handleSave}
    />
  )
}
