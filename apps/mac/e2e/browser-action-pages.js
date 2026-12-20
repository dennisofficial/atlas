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
<iframe id="same-frame" title="Same frame" src="/frame-same" style="position:absolute;left:600px;top:100px;width:240px;height:100px;border:0"></iframe>
<iframe id="cross-frame" title="Cross frame" src="__CROSS__" style="position:absolute;left:600px;top:230px;width:240px;height:100px;border:0"></iframe>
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

export const FRAME_PAGE = (label) => `<!doctype html>
<html>
<head><meta charset="utf-8"><title>${label} frame</title></head>
<body style="margin:0;font-family:sans-serif">
<button id="frame-button" style="display:block;width:200px;height:36px">${label} action</button>
<input id="frame-field" aria-label="Frame field" style="display:block;width:200px;height:30px" />
<script>
  window.frameClicks = 0
  document.getElementById('frame-button').addEventListener('click', () => {
    window.frameClicks += 1
    document.getElementById('frame-button').textContent = '${label} clicked ' + window.frameClicks
  })
</script>
</body>
</html>`

const rowsOf = (count) => {
  const rows = []
  for (let index = 1; index <= count; index += 1)
    rows.push(
      `<tr><td>Row ${index}</td><td>Value ${index}</td><td><button>Open ${index}</button></td></tr>`,
    )
  return rows.join('')
}

export const LARGE_PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Large page</title></head>
<body style="margin:0;font-family:sans-serif">
<h1>Large page</h1>
<table>${rowsOf(5000)}</table>
<script>
  window.opened = 0
  document.addEventListener('click', (event) => {
    if (event.target.tagName === 'BUTTON') window.opened += 1
  })
</script>
</body>
</html>`

export const TOOLS_PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Tool fixture</title></head>
<body style="margin:0;font-family:sans-serif">
<button id="before" style="position:absolute;left:20px;top:20px;width:120px;height:30px">Before</button>
<input id="field" aria-label="Field" style="position:absolute;left:20px;top:60px;width:240px;height:30px" value="abcdef" />
<button id="menu" style="position:absolute;left:20px;top:110px;width:200px;height:40px">Menu box</button>
<button id="dbl" style="position:absolute;left:20px;top:170px;width:140px;height:32px">Double</button>
<div id="slider" role="button" tabindex="0" aria-label="Slider" style="position:absolute;left:20px;top:220px;width:300px;height:30px;background:#ddd">slider</div>
<div id="card" draggable="true" role="button" tabindex="0" aria-label="Card" style="position:absolute;left:20px;top:270px;width:120px;height:60px;background:#cde">card</div>
<div id="drop" role="button" tabindex="0" aria-label="Drop zone" style="position:absolute;left:360px;top:270px;width:160px;height:60px;background:#dec">drop</div>
<button id="late" style="position:absolute;left:20px;top:360px;width:140px;height:30px">Late</button>
<button id="remove" style="position:absolute;left:20px;top:410px;width:140px;height:30px">Remove</button>
<button id="removable" style="position:absolute;left:200px;top:410px;width:120px;height:30px">Remove me</button>
<button id="logger" style="position:absolute;left:20px;top:460px;width:140px;height:30px">Log</button>
<button id="fetch" style="position:absolute;left:20px;top:510px;width:140px;height:30px">Fetch</button>
<button id="alert" style="position:absolute;left:20px;top:560px;width:140px;height:30px">Alert</button>
<button id="confirm" style="position:absolute;left:20px;top:610px;width:140px;height:30px">Confirm</button>
<button id="prompt" style="position:absolute;left:20px;top:660px;width:140px;height:30px">Prompt</button>
<button id="counter" style="position:absolute;left:20px;top:710px;width:140px;height:30px">Counter</button>
<input id="file" aria-label="Doc file" type="file" multiple style="position:absolute;left:20px;top:760px;width:240px" />
<div id="out" style="position:absolute;left:20px;top:810px">ready</div>
<button id="download" style="position:absolute;left:20px;top:860px;width:140px;height:30px">Download</button>
<iframe id="tools-cross" title="Tools frame" src="__CROSS__/frame-tools" style="position:absolute;left:420px;top:20px;width:300px;height:140px;border:0"></iframe>
<script>
  window.clicks = 0
  window.dblClicks = 0
  window.menuAt = null
  window.dragValue = 0
  window.html5Dropped = false
  window.uploaded = []
  window.frameUploads = []
  window.keys = []
  const out = document.getElementById('out')
  document.getElementById('before').addEventListener('click', () => { out.textContent = 'before clicked' })
  document.getElementById('menu').addEventListener('contextmenu', (event) => {
    event.preventDefault()
    window.menuAt = { x: event.clientX, y: event.clientY, button: event.button }
    out.textContent = 'menu opened'
  })
  document.getElementById('dbl').addEventListener('dblclick', () => {
    window.dblClicks += 1
    out.textContent = 'double ' + window.dblClicks
  })
  let dragging = false
  const slider = document.getElementById('slider')
  slider.addEventListener('mousedown', () => { dragging = true })
  document.addEventListener('mousemove', (event) => {
    if (!dragging) return
    window.dragValue = Math.round(event.clientX)
    out.textContent = 'drag ' + Math.round(event.clientX)
  })
  document.addEventListener('mouseup', () => { dragging = false })
  const card = document.getElementById('card')
  card.addEventListener('dragstart', (event) => { event.dataTransfer.setData('text/plain', 'card') })
  const drop = document.getElementById('drop')
  drop.addEventListener('dragover', (event) => event.preventDefault())
  drop.addEventListener('drop', (event) => {
    event.preventDefault()
    window.html5Dropped = true
    out.textContent = 'dropped ' + event.dataTransfer.getData('text/plain')
  })
  document.getElementById('late').addEventListener('click', () => {
    setTimeout(() => {
      if (document.getElementById('late-text') !== null) return
      const line = document.createElement('p')
      line.id = 'late-text'
      line.textContent = 'Arrived later'
      document.body.appendChild(line)
    }, 250)
  })
  document.getElementById('remove').addEventListener('click', () => {
    document.getElementById('removable')?.remove()
  })
  document.getElementById('logger').addEventListener('click', () => { console.error('boom from the page') })
  document.getElementById('fetch').addEventListener('click', () => { fetch('/missing').catch(() => undefined) })
  document.getElementById('alert').addEventListener('click', () => { alert('Hello alert') })
  document.getElementById('confirm').addEventListener('click', () => {
    out.textContent = confirm('Proceed?') ? 'confirmed' : 'dismissed'
  })
  document.getElementById('prompt').addEventListener('click', () => {
    out.textContent = 'prompt ' + prompt('Your name?', '')
  })
  document.getElementById('counter').addEventListener('click', () => {
    window.clicks += 1
    out.textContent = 'count ' + window.clicks
  })
  document.getElementById('file').addEventListener('change', (event) => {
    window.uploaded = [...event.target.files].map((file) => file.name + ':' + file.size)
    out.textContent = 'uploaded ' + window.uploaded.join(',')
  })
  document.getElementById('download').addEventListener('click', () => {
    window.location.href = '/download'
  })
  document.addEventListener('keydown', (event) => {
    window.keys.push({ key: event.key, meta: event.metaKey, control: event.ctrlKey, shift: event.shiftKey })
  })
  window.addEventListener('message', (event) => {
    if (event.data?.atlasFrameUpload === undefined) return
    window.frameUploads.push(event.data.atlasFrameUpload)
    out.textContent = 'frame ' + event.data.atlasFrameUpload.join(',')
  })
  window.addEventListener('message', (event) => {
    if (event.data?.atlasFrameDialog === undefined) return
    window.frameDialog = event.data.atlasFrameDialog
    out.textContent = 'frame dialog ' + event.data.atlasFrameDialog
  })
</script>
</body>
</html>`

export const FRAME_TOOLS_PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Tools frame</title></head>
<body style="margin:0;font-family:sans-serif">
<button id="frame-button" style="display:block;width:200px;height:32px">Frame action</button>
<input id="frame-file" aria-label="Frame file" type="file" style="display:block;width:200px" />
<button id="frame-alert" style="display:block;width:200px;height:28px">Frame alert</button>
<button id="frame-confirm" style="display:block;width:200px;height:28px">Frame confirm</button>
<script>
  document.getElementById('frame-file').addEventListener('change', (event) => {
    const names = [...event.target.files].map((file) => file.name + ':' + file.size)
    parent.postMessage({ atlasFrameUpload: names }, '*')
  })
  document.getElementById('frame-alert').addEventListener('click', () => {
    alert('Frame alert said')
  })
  document.getElementById('frame-confirm').addEventListener('click', () => {
    parent.postMessage({ atlasFrameDialog: confirm('Frame confirm?') }, '*')
  })
</script>
</body>
</html>`
