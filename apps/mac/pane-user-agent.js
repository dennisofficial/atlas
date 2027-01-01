const ELECTRON_PRODUCTS = /(\(KHTML, like Gecko\)) .*?Chrome\/(\d+)\S* .*?(Safari\/\S+)$/

export const GOOGLE_SIGN_IN_URLS = [
  'https://accounts.google.com/*',
  'https://accounts.youtube.com/*',
]

export function chromeUserAgentOf(userAgent) {
  return userAgent.replace(ELECTRON_PRODUCTS, '$1 Chrome/$2.0.0.0 $3')
}

// Electron ignores session.setUserAgent for the first page of a window.open popup, so only the
// app-wide fallback also covers sign-in popups.
export function presentAsChrome(app) {
  const electronUserAgent = app.userAgentFallback
  app.userAgentFallback = chromeUserAgentOf(electronUserAgent)
  return electronUserAgent
}

// Google refuses a sign-in from Electron that claims to be plain Chrome ("This browser or app may
// not be secure") and accepts Electron's own user agent: https://github.com/stablyai/orca/issues/11518
export function presentElectronToGoogleSignIn({ session, electronUserAgent }) {
  session.webRequest.onBeforeSendHeaders({ urls: GOOGLE_SIGN_IN_URLS }, (details, respond) =>
    respond({ requestHeaders: { ...details.requestHeaders, 'User-Agent': electronUserAgent } }),
  )
}
