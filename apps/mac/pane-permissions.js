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

export function createPermissionPolicy({
  requestPermission,
  initial = [],
  changed = () => undefined,
} = {}) {
  const remembered = new Map()
  const keyOf = ({ origin, permission }) => `${origin}\n${permission}`

  for (const entry of initial) {
    const origin = originOf(entry?.origin)
    if (origin === undefined || !promptedPermission(entry?.permission)) continue
    remembered.set(keyOf({ origin, permission: entry.permission }), {
      origin,
      permission: entry.permission,
      allowed: entry.allowed === true,
    })
  }

  const decided = ({ origin, permission }) => {
    if (origin === undefined) return false
    return remembered.get(keyOf({ origin, permission }))?.allowed === true
  }

  const list = () =>
    [...remembered.values()]
      .map(({ origin, permission, allowed }) => ({ origin, permission, allowed }))
      .sort(
        (left, right) =>
          left.origin.localeCompare(right.origin) ||
          left.permission.localeCompare(right.permission),
      )

  const set = (decision = {}) => {
    const origin = originOf(decision.origin)
    const { permission, allowed } = decision
    if (origin === undefined || !promptedPermission(permission)) return
    const key = keyOf({ origin, permission })
    if (allowed === null) {
      if (!remembered.delete(key)) return
      changed()
      return
    }
    if (typeof allowed !== 'boolean') return
    if (remembered.get(key)?.allowed === allowed) return
    remembered.set(key, { origin, permission, allowed })
    changed()
  }

  const ask = async ({ origin, permission, details }) => {
    if (origin === undefined || !promptedPermission(permission)) return false
    const key = keyOf({ origin, permission })
    const known = remembered.get(key)
    if (known !== undefined) return known.allowed
    if (requestPermission === undefined) return false
    let allowed = false
    try {
      allowed = (await requestPermission({ origin, permission, details })) === true
    } catch {
      allowed = false
    }
    remembered.set(key, { origin, permission, allowed })
    changed()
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

  return { ask, decided, answer, list, set }
}

const requestingOriginOf = (details) =>
  originOf(details?.requestingUrl ?? details?.requestingOrigin)

export function applyPanePermissions({
  session,
  requestPermission,
  initial = [],
  changed = () => undefined,
}) {
  const policy = createPermissionPolicy({ requestPermission, initial, changed })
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
