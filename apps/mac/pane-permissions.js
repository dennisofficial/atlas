const GRANTED = new Set(['clipboard-sanitized-write', 'fullscreen'])

const PROMPTED = new Set([
  'clipboard-read',
  'display-capture',
  'geolocation',
  'media',
  'mediaKeySystem',
  'midi',
  'midiSysex',
  'notifications',
  'pointerLock',
  'speaker-selection',
  'storage-access',
  'top-level-storage-access',
  'window-management',
])

export function permissionGranted(permission) {
  return GRANTED.has(permission)
}

export function promptedPermission(permission) {
  return PROMPTED.has(permission)
}

export function originOf(value) {
  if (typeof value !== 'string' || value === '') return undefined
  try {
    const { origin } = new URL(value)
    return origin === 'null' ? undefined : origin
  } catch {
    return undefined
  }
}

export function createPermissionPolicy({ requestPermission } = {}) {
  const remembered = new Map()
  const keyOf = ({ origin, permission }) => `${origin}\n${permission}`

  const decided = ({ origin, permission }) => {
    if (origin === undefined) return false
    return remembered.get(keyOf({ origin, permission })) === true
  }

  const ask = async ({ origin, permission, details }) => {
    if (origin === undefined || !promptedPermission(permission)) return false
    const key = keyOf({ origin, permission })
    if (remembered.has(key)) return remembered.get(key) === true
    if (requestPermission === undefined) return false
    let allowed = false
    try {
      allowed = (await requestPermission({ origin, permission, details })) === true
    } catch {
      allowed = false
    }
    remembered.set(key, allowed)
    return allowed
  }

  const answer = ({ permission, origin, details, callback }) => {
    if (permissionGranted(permission)) {
      callback(true)
      return
    }
    if (!promptedPermission(permission)) {
      callback(false)
      return
    }
    ask({ origin, permission, details }).then(callback, () => callback(false))
  }

  return { ask, decided, answer }
}

const requestingOriginOf = (details) =>
  originOf(details?.requestingUrl ?? details?.requestingOrigin)

export function applyPanePermissions({ session, requestPermission }) {
  const policy = createPermissionPolicy({ requestPermission })
  session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    policy.answer({ permission, origin: requestingOriginOf(details), details, callback })
  })
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin) => {
    if (permissionGranted(permission)) return true
    if (!promptedPermission(permission)) return false
    return policy.decided({ origin: originOf(requestingOrigin), permission })
  })
  return policy
}
