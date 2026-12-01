export function paneBoundsOf({ rect, radius }) {
  const clip = typeof radius === 'number' && radius > 0 ? radius : 0
  return {
    cover: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    clip: { x: 0, y: clip === 0 ? 0 : -clip, width: rect.width, height: rect.height + clip },
    content: { x: 0, y: clip, width: rect.width, height: rect.height },
    radius: clip,
  }
}

export function placePane({ pane, rect, radius }) {
  const bounds = paneBoundsOf({ rect, radius })
  pane.cover.setBounds(bounds.cover)
  pane.clip.setBounds(bounds.clip)
  // setBackgroundBlur(0) creates the compositor layer required to mask child surfaces: https://github.com/electron/electron/blob/v45.2.3/shell/browser/api/electron_api_view.cc
  pane.clip.setBackgroundBlur(0)
  pane.clip.setBorderRadius(bounds.radius)
  pane.view.setBounds(bounds.content)
}

export function showPane({ pane, visible }) {
  pane.cover.setVisible(visible)
}
