import * as ImagePicker from 'expo-image-picker'
import { useCallback, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import {
  bareBase64Of,
  PHOTO_REMOVE_FAILED,
  PHOTO_UPLOAD_FAILED,
  photoUploadProblemOf,
  PROJECT_PHOTO_ASPECT,
  PROJECT_PHOTO_QUALITY,
} from './project-photo-upload'

const pickSquarePhoto = async (): Promise<string | null> => {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (!permission.granted) return null
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: PROJECT_PHOTO_ASPECT,
    quality: PROJECT_PHOTO_QUALITY,
    base64: true,
  })
  if (result.canceled) return null
  const data = result.assets[0]?.base64
  return data === undefined || data === null ? null : bareBase64Of(data)
}

export const useProjectPhoto = ({ onChanged }: { onChanged: () => void }) => {
  const { api } = useAuth()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const handleChangePhoto = useCallback(
    async (projectId: string) => {
      if (api === undefined) return
      setFailure(null)
      const data = await pickSquarePhoto()
      if (data === null) return
      const problem = photoUploadProblemOf(data)
      if (problem !== null) {
        setFailure(problem)
        return
      }
      setBusy(true)
      try {
        await api.projects.setPhoto.mutate({ projectId, data })
        onChanged()
      } catch {
        setFailure(PHOTO_UPLOAD_FAILED)
      } finally {
        setBusy(false)
      }
    },
    [api, onChanged],
  )

  const handleRemovePhoto = useCallback(
    async (projectId: string) => {
      if (api === undefined) return
      setFailure(null)
      setBusy(true)
      try {
        await api.projects.removePhoto.mutate({ projectId })
        onChanged()
      } catch {
        setFailure(PHOTO_REMOVE_FAILED)
      } finally {
        setBusy(false)
      }
    },
    [api, onChanged],
  )

  return { busy, failure, handleChangePhoto, handleRemovePhoto }
}
