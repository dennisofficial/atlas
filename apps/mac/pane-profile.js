export const DEFAULT_PROFILE_ID = 'default'
export const DEFAULT_PROFILE_PARTITION = 'persist:spike'

const PROFILE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function validProfileId(value) {
  return value === DEFAULT_PROFILE_ID || (typeof value === 'string' && PROFILE_UUID.test(value))
}

export function profileIdOf(value) {
  return validProfileId(value) ? value : DEFAULT_PROFILE_ID
}

export function partitionOfProfile(profileId) {
  const id = profileIdOf(profileId)
  return id === DEFAULT_PROFILE_ID ? DEFAULT_PROFILE_PARTITION : `persist:atlas-${id}`
}
