const needleLines = ['needle one', 'needle two', 'needle three']

export function pageHtml({ path }) {
  const next = path === '/a' ? '/b' : path === '/b' ? '/c' : '/a'
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${path}</title>
<style>
html,body{margin:0;height:100%;background:rgb(0,0,0)}
#live{position:fixed;inset:0;background:rgb(0,190,0)}
#field{position:fixed;left:40px;top:40px;width:240px;height:36px;font:14px sans-serif}
#link{position:fixed;left:40px;top:96px;padding:6px 10px;background:rgb(255,255,255);color:rgb(0,0,0);font:14px sans-serif}
#needles{position:absolute;left:40px;top:160px;color:rgb(0,20,0);font:14px monospace}
</style></head>
<body>
<div id="live"></div>
<input id="field" aria-label="Browser field">
<a id="link" href="${next}">next page</a>
<div id="needles">${needleLines.join('<br>')}</div>
<div style="height:2400px"></div>
<script>
window.clicks = 0
window.ticks = 0
window.escapes = 0
window.keys = []
window.lastClickModifiers = null
window.fixtureColorBand = 190
document.addEventListener('mousedown', (event) => {
  window.clicks += 1
  window.lastClickModifiers = {
    meta: event.metaKey,
    alt: event.altKey,
    ctrl: event.ctrlKey,
    shift: event.shiftKey,
  }
})
document.addEventListener('keydown', (event) => {
  window.keys.push({
    key: event.key,
    meta: event.metaKey,
    alt: event.altKey,
    ctrl: event.ctrlKey,
    shift: event.shiftKey,
  })
  if (event.key === 'Escape') window.escapes += 1
})
const live = document.getElementById('live')
window.paintFixtureFrame = () => {
  const green = Math.round(window.fixtureColorBand + (20 * (Date.now() % 800)) / 800)
  live.style.background = 'rgb(0,' + green + ',0)'
}
setInterval(() => {
  window.ticks += 1
  window.paintFixtureFrame()
}, 40)
window.paintFixtureFrame()
</script>
</body></html>`
}
