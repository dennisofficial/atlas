const accounts = ['someone@example.com', 'other@example.com']

export const FRICTION_PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Friction</title></head>
<body style="font-family:sans-serif;margin:0;padding:8px">
<main>
<label for="country">Country</label>
<select id="country"><option>France</option><optgroup label="Americas"><option value="ca">Canada</option></optgroup></select>
<label for="toppings">Toppings</label>
<select id="toppings" multiple size="3"><option>Basil</option><option>Olives</option></select>
<div style="position:relative;height:200px">
<button id="open" type="button">Choose account</button>
<button id="behind" type="button" style="position:absolute;top:60px;left:0">Behind</button>
<div id="menu" role="listbox" aria-label="Accounts" hidden style="position:absolute;top:40px;left:0;width:320px;height:120px;background:#fff;border:1px solid #888">
<div role="group" aria-label="Recent">${accounts.map((account) => `<div role="option" style="padding:8px"><span>${account}</span></div>`).join('')}</div>
</div>
</div>
<div style="position:relative;height:60px">
<button id="veiled" type="button">Veiled</button>
<div id="veil" class="backdrop" style="position:absolute;inset:0"></div>
</div>
<button id="chatter" type="button">Start chatter</button>
</main>
<script>
  const menu = document.getElementById('menu')
  document.getElementById('open').addEventListener('click', () => { menu.hidden = false })
  for (const option of menu.querySelectorAll('[role="option"]'))
    option.addEventListener('click', () => { window.picked = option.textContent; menu.hidden = true })
  document.getElementById('chatter').addEventListener('click', () => {
    setInterval(() => { fetch('/beat') }, 100)
  })
  fetch('/hang')
</script>
</body>
</html>`
