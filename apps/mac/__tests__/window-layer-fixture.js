export class FakeView {
  constructor(webContents = { focus: () => undefined }) {
    this.webContents = webContents
    this.bounds = undefined
    this.background = []
    this.visible = true
  }

  setBounds(bounds) {
    this.bounds = bounds
  }

  setBackgroundColor(color) {
    this.background.push(color)
  }

  setVisible(visible) {
    this.visible = visible
  }

  getVisible() {
    return this.visible
  }
}

export const fakeWindow = ({ width = 1280, height = 820, origin = { x: 0, y: 0 } } = {}) => {
  const listeners = new Map()
  const content = {
    children: [],
    addChildView(view, index) {
      const at = this.children.indexOf(view)
      if (at !== -1) this.children.splice(at, 1)
      if (typeof index === 'number') this.children.splice(index, 0, view)
      else this.children.push(view)
    },
    removeChildView(view) {
      const at = this.children.indexOf(view)
      if (at !== -1) this.children.splice(at, 1)
    },
  }
  const win = {
    contentView: content,
    size: { width, height },
    origin,
    getContentBounds: () => ({
      x: win.origin.x,
      y: win.origin.y,
      width: win.size.width,
      height: win.size.height,
    }),
    on: (event, handler) => listeners.set(event, handler),
    off: (event, handler) => {
      if (listeners.get(event) === handler) listeners.delete(event)
    },
    emit: (event) => listeners.get(event)?.(),
    listenerCount: () => listeners.size,
  }
  return { win, content, listeners }
}
