import { createBrowserLibrary } from '../browser-library.js'

export function fakeContents({ url = '', title = '' } = {}) {
  const listeners = new Map()
  const contents = {
    getURL: () => contents.url,
    getTitle: () => contents.title,
    on: (name, handler) => listeners.set(name, [...(listeners.get(name) ?? []), handler]),
    removeListener: (name, handler) =>
      listeners.set(
        name,
        (listeners.get(name) ?? []).filter((listener) => listener !== handler),
      ),
    emit: (name, ...args) => {
      for (const handler of listeners.get(name) ?? []) handler({}, ...args)
    },
    listenersOf: (name) => listeners.get(name) ?? [],
    url,
    title,
  }
  return contents
}

export const navigate = ({ contents, url, title = '' }) => {
  contents.url = url
  contents.title = title
  contents.emit('did-navigate', url)
}

export const navigateInPage = ({ contents, url, isMainFrame = true }) => {
  contents.url = url
  contents.emit('did-navigate-in-page', url, isMainFrame)
}

export const retitle = ({ contents, title }) => {
  contents.title = title
  contents.emit('page-title-updated', title)
}

export const silent = () => createBrowserLibrary()
