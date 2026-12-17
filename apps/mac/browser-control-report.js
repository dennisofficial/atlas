export const NO_TABS_MESSAGE =
  'No browser tab is open for this session. Use open with a url to open one.'

const labelOf = ({ tab, controlled }) => {
  const name = tab.host === '' ? 'a page' : tab.host
  const marks = []
  if (tab.presented) marks.push('on screen')
  if (controlled) marks.push('controlled')
  const label = `${tab.tabId ?? 'tab'} ${name}`
  return marks.length === 0 ? label : `${label} (${marks.join(', ')})`
}

export const tabsMessageOf = ({ tabs, humanId, activeId }) => {
  if (tabs.length === 0) return { ok: true, message: NO_TABS_MESSAGE }
  const described = tabs.map((tab) =>
    labelOf({ tab, controlled: tab.id === humanId || tab.id === activeId }),
  )
  const shown = tabs.find((tab) => tab.presented)
  return {
    ok: true,
    message: `Open tabs: ${described.join('; ')}`,
    ...(shown === undefined ? {} : { tabId: shown.tabId, host: shown.host }),
  }
}

const popupLineOf = (tabIds) =>
  `The link opened a new tab: ${tabIds.join(', ')}. Use that tabId for the next actions.`

export const withPopupNote = (result, tabIds) => {
  if (result.ok !== true || tabIds.length === 0) return result
  const line = popupLineOf(tabIds)
  return { ...result, message: result.message === '' ? line : `${result.message}\n${line}` }
}
