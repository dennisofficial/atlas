export interface ReservedTab {
  navigate: (url: string) => void
  close: () => void
}

export type TabReserver = () => ReservedTab | undefined

const reserveBrowserTab: TabReserver = () => {
  const tab = window.open('', '_blank')
  if (tab === null) return undefined
  tab.opener = null
  return {
    navigate: (url) => tab.location.replace(url),
    close: () => tab.close(),
  }
}

export function openFreshUrl(args: {
  resolve: () => Promise<string | undefined>
  reserve?: TabReserver | undefined
}): void {
  const reserve = args.reserve ?? reserveBrowserTab
  const tab = reserve()
  const abandon = () => {
    tab?.close()
  }
  void args
    .resolve()
    .then((url) => {
      if (url === undefined) return abandon()
      if (tab === undefined) {
        window.open(url, '_blank', 'noopener,noreferrer')
        return
      }
      tab.navigate(url)
    })
    .catch(abandon)
}
