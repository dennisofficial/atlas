export const WEBAUTHN_APP_BUNDLE_ID = 'io.byatlas.mac'
export const WEBAUTHN_TEAM_ID = '9H7HK25CVR'
export const WEBAUTHN_KEYCHAIN_ACCESS_GROUP = `${WEBAUTHN_TEAM_ID}.${WEBAUTHN_APP_BUNDLE_ID}.webauthn`
export const WEBAUTHN_PROMPT_REASON = 'sign in to $1'

export const EWebAuthn = Object.freeze({
  Available: 'available',
  NotMac: 'not-mac',
  UnsupportedElectron: 'unsupported-electron',
  NoTouchId: 'no-touch-id',
  ConfigureFailed: 'configure-failed',
})

export function configureTouchIdWebAuthn({
  app,
  systemPreferences,
  platform = process.platform,
  keychainAccessGroup = WEBAUTHN_KEYCHAIN_ACCESS_GROUP,
  promptReason = WEBAUTHN_PROMPT_REASON,
  log = () => {},
} = {}) {
  if (platform !== 'darwin') return { available: false, reason: EWebAuthn.NotMac }
  if (typeof app?.configureWebAuthn !== 'function')
    return { available: false, reason: EWebAuthn.UnsupportedElectron }
  if (typeof systemPreferences?.canPromptTouchID === 'function') {
    let canPrompt = false
    try {
      canPrompt = systemPreferences.canPromptTouchID() === true
    } catch (error) {
      log(`asking whether this Mac has Touch ID failed: ${error.message}`)
    }
    if (!canPrompt) return { available: false, reason: EWebAuthn.NoTouchId }
  }

  try {
    app.configureWebAuthn({ touchID: { keychainAccessGroup, promptReason } })
  } catch (error) {
    log(`Could not enable Touch ID passkeys: ${error.message}`)
    return { available: false, reason: EWebAuthn.ConfigureFailed }
  }
  return { available: true, reason: EWebAuthn.Available, keychainAccessGroup }
}

export function attachWebAuthnAccountPicker({ session, dialog, windowNow, log = () => {} }) {
  if (typeof session?.on !== 'function') return
  session.on('select-webauthn-account', (_event, details, callback) => {
    const accounts = Array.isArray(details?.accounts) ? details.accounts : []
    if (accounts.length <= 1) return callback(accounts[0]?.credentialId)
    chooseAccount({ dialog, windowNow, relyingPartyId: details?.relyingPartyId, accounts }).then(
      (credentialId) => callback(credentialIdOf({ accounts, credentialId })),
      (error) => {
        log(`asking which account to sign in with failed: ${error?.message ?? error}`)
        callback(undefined)
      },
    )
  })
}

export function setupWebAuthn({
  app,
  systemPreferences,
  dialog,
  windowNow = () => undefined,
  platform = process.platform,
  keychainAccessGroup = WEBAUTHN_KEYCHAIN_ACCESS_GROUP,
  promptReason = WEBAUTHN_PROMPT_REASON,
  log = () => {},
} = {}) {
  if (platform !== 'darwin') return () => {}
  configureTouchIdWebAuthn({
    app,
    systemPreferences,
    platform,
    keychainAccessGroup,
    promptReason,
    log,
  })
  const attached = new WeakSet()
  return (session) => {
    if (attached.has(session)) return
    attached.add(session)
    attachWebAuthnAccountPicker({ session, dialog, windowNow, log })
  }
}

const credentialIdOf = ({ accounts, credentialId }) =>
  accounts.some((account) => account.credentialId === credentialId) ? credentialId : undefined

const accountLabelOf = (account, index) =>
  account.displayName ?? account.name ?? `Account ${index + 1}`

const CANCEL_LABEL = 'Cancel'

async function chooseAccount({ dialog, windowNow, relyingPartyId, accounts }) {
  const options = {
    type: 'question',
    message: `Sign in to ${relyingPartyId}`,
    detail: 'More than one account on this Mac can sign in. Choose the one to use.',
    buttons: [...accounts.map(accountLabelOf), CANCEL_LABEL],
    defaultId: 0,
    cancelId: accounts.length,
    noLink: true,
  }
  const win = typeof windowNow === 'function' ? windowNow() : undefined
  const { response } =
    win === undefined
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(win, options)
  return accounts[response]?.credentialId
}
