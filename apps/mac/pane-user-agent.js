const ELECTRON_PRODUCTS = /(\(KHTML, like Gecko\)) .*?Chrome\/(\d+)\S* .*?(Safari\/\S+)$/

export function chromeUserAgentOf(userAgent) {
  return userAgent.replace(ELECTRON_PRODUCTS, '$1 Chrome/$2.0.0.0 $3')
}

// Electron ignores session.setUserAgent for the first page of a window.open popup, so only the
// app-wide fallback also covers sign-in popups.
export function presentAsChrome(app) {
  app.userAgentFallback = chromeUserAgentOf(app.userAgentFallback)
}
