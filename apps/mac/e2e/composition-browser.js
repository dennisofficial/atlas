export const BROWSER_PAGE = `data:text/html,${encodeURIComponent(`
<html lang="en"><body style="margin:0;background:rgb(0,0,0)">
<div style="height:1600px"></div>
<div id="live" style="position:fixed;inset:0;background:rgb(0,200,0)"></div>
<input id="field" aria-label="Browser field" style="position:fixed;left:40px;top:40px;width:240px;height:36px;font:14px sans-serif">
<script>
window.clicks = 0
window.ticks = 0
window.fixtureColorBand = 190
document.addEventListener('mousedown', () => { window.clicks += 1 })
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
</body></html>`)}`

export async function setBrowserBand({ browser, band }) {
  await browser.executeJavaScript(`new Promise((resolve) => {
    window.fixtureColorBand = ${band}
    window.paintFixtureFrame()
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))
  })`)
}
