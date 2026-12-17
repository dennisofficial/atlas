export const PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Browser action fixture</title></head>
<body style="margin:0;font-family:sans-serif">
<h1 id="title">Browser action fixture</h1>
<nav aria-label="Main"><a href="/next" id="next">Second page</a> <a href="#docs">Docs</a></nav>
<main>
<button id="increment" style="position:absolute;left:40px;top:100px;width:160px;height:60px">Increment</button>
<form id="form" style="position:absolute;left:40px;top:190px">
<label for="field">Email</label>
<input id="field" style="width:300px;height:40px" />
<label for="secret">Password</label>
<input id="secret" type="password" style="width:300px;height:30px" />
<label><input id="remember" type="checkbox" /> Remember me</label>
<label for="country">Country</label>
<select id="country"><option value="us">United States</option><option value="ca">Canada</option></select>
<button id="submit" type="submit">Sign in</button>
</form>
<div id="reveal" style="position:absolute;left:40px;top:560px;width:200px;height:40px;cursor:pointer">Reveal details</div>
<div style="position:absolute;top:620px;left:0;height:3000px;width:10px">tall page</div>
<div style="position:absolute;top:780px">Lower section</div>
<button id="far" style="position:absolute;left:40px;top:3000px;width:200px;height:40px">Far away</button>
<div style="position:absolute;top:3100px">Off screen</div>
<div id="shadow-host" style="position:absolute;left:400px;top:560px"></div>
<div hidden>Hidden text</div>
<div aria-hidden="true">Quiet text</div>
<button style="position:absolute;left:-100px;top:95px;width:106px;height:30px">Clipped</button>
</main>
<script>
  window.clicks = 0
  window.farClicks = 0
  window.keys = []
  window.submits = 0
  window.wheels = []
  document.getElementById('form').addEventListener('submit', (event) => { event.preventDefault(); window.submits += 1 })
  document.addEventListener('wheel', (event) => window.wheels.push({ dy: event.deltaY, x: event.clientX, y: event.clientY }), { passive: true })
  document.getElementById('increment').addEventListener('click', () => {
    window.clicks += 1
    document.getElementById('title').textContent = 'clicks ' + window.clicks
  })
  document.getElementById('far').addEventListener('click', () => { window.farClicks += 1 })
  document.getElementById('reveal').addEventListener('click', () => {
    if (document.getElementById('confirm') !== null) return
    const confirm = document.createElement('button')
    confirm.id = 'confirm'
    confirm.textContent = 'Confirm'
    document.getElementById('reveal').after(confirm)
  })
  document.addEventListener('keydown', (event) => window.keys.push(event.key))
  window.shadowClicks = 0
  const host = document.getElementById('shadow-host')
  const root = host.attachShadow({ mode: 'open' })
  const shadowButton = document.createElement('button')
  shadowButton.textContent = 'Shadow action'
  shadowButton.style.width = '180px'
  shadowButton.style.height = '40px'
  shadowButton.addEventListener('click', () => {
    window.shadowClicks += 1
  })
  root.appendChild(shadowButton)
</script>
</body>
</html>`

export const NEXT_PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Second page</title></head>
<body style="margin:0;font-family:sans-serif"><h1>Second page</h1><p>You arrived.</p></body>
</html>`
