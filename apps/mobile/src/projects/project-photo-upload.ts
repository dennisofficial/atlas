import { MAX_PROJECT_PHOTO_UPLOAD_BYTES } from '@dltech/atlas-wire/web'

export const PROJECT_PHOTO_QUALITY = 0.7
export const PROJECT_PHOTO_ASPECT: [number, number] = [1, 1]

export const PHOTO_TOO_LARGE = 'That photo is too large. Crop it closer and try again.'
export const PHOTO_UPLOAD_FAILED = 'The photo could not be saved.'
export const PHOTO_REMOVE_FAILED = 'The photo could not be removed.'

const DATA_URL_PREFIX = /^data:[^,]*,/

export const bareBase64Of = (data: string): string => data.replace(DATA_URL_PREFIX, '')

export const base64ByteLengthOf = (data: string): number => {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.floor((data.length * 3) / 4) - padding
}

export const photoUploadProblemOf = (data: string): string | null =>
  base64ByteLengthOf(data) > MAX_PROJECT_PHOTO_UPLOAD_BYTES ? PHOTO_TOO_LARGE : null
