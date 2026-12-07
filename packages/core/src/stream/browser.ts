export enum EStreamBrowser {
  SafariIos = 'safari-ios',
  Safari = 'safari',
  Chrome = 'chrome',
  Firefox = 'firefox',
  Edge = 'edge',
  Other = 'other',
}

export const streamBrowserOf = (userAgent: string | undefined): EStreamBrowser => {
  const ua = (userAgent ?? '').toLowerCase()
  if (ua.includes('edg/')) return EStreamBrowser.Edge
  if (ua.includes('firefox/')) return EStreamBrowser.Firefox
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) {
    return EStreamBrowser.SafariIos
  }
  if (ua.includes('safari/') && !ua.includes('chrome/') && !ua.includes('chromium/')) {
    return EStreamBrowser.Safari
  }
  if (ua.includes('chrome/') || ua.includes('chromium/')) return EStreamBrowser.Chrome
  return EStreamBrowser.Other
}
