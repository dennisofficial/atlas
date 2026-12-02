import { BaseWindow, WebContentsView } from 'electron'

const hosts = new WeakMap()
const windows = new Map()

export function createAppWindow({ width, height, webPreferences }) {
  const win = new BaseWindow({ width, height, resizable: true, titleBarStyle: 'hiddenInset' })
  const host = new WebContentsView({ webPreferences })
  win.contentView.addChildView(host)
  win.webContents = host.webContents
  win.loadURL = (url) => host.webContents.loadURL(url)
  hosts.set(win, host)
  windows.set(host.webContents, win)
  win.on('closed', () => {
    const contents = host.webContents
    windows.delete(contents)
    hosts.delete(win)
    if (!contents.isDestroyed()) contents.close()
  })
  return win
}

export function windowOf(contents) {
  return windows.get(contents)
}

export function hostOf(win) {
  return hosts.get(win)
}
