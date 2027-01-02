const PAGE = `<!doctype html>
<title>Fixture</title>
<body style="margin:0">
<button id="count">Count</button>
<button id="break">Break</button>
<button id="ask">Ask</button>
<label for="email">Email</label><input id="email">
<label for="country">Country</label>
<select id="country"><option value="us">United States</option><option value="ca">Canada</option></select>
<button id="plan" aria-haspopup="listbox">Plan</button>
<div id="plans" role="listbox" hidden><div role="option" tabindex="0">Solo</div><div role="option" tabindex="0">Team</div></div>
<div role="button" draggable="true" id="card" style="position:absolute;left:300px;top:10px;width:80px;height:40px">Card</div>
<div role="button" id="drop" style="position:absolute;left:420px;top:10px;width:80px;height:40px">Drop</div>
<input type="file" aria-label="Document">
<a href="/next" target="_blank">Open next</a>
<a href="/report">Report</a>
<iframe title="Other origin" src="__CROSS__/frame"></iframe>
<div style="height:3000px"></div>
<script>
  window.state = {}
  const on = (id, type, handler) => document.getElementById(id).addEventListener(type, handler)
  on('count', 'click', () => { state.count = (state.count ?? 0) + 1 })
  on('break', 'click', () => console.error('broken on purpose'))
  on('ask', 'click', () => { state.answer = confirm('Proceed?') })
  on('email', 'input', (event) => { state.email = event.target.value })
  on('country', 'change', (event) => { state.country = event.target.value })
  on('plan', 'click', () => { document.getElementById('plans').hidden = false })
  on('plans', 'click', (event) => { state.plan = event.target.textContent; event.currentTarget.hidden = true })
  on('card', 'dragstart', (event) => event.dataTransfer.setData('text/plain', 'card'))
  on('drop', 'dragover', (event) => event.preventDefault())
  on('drop', 'drop', (event) => { event.preventDefault(); state.dropped = event.dataTransfer.getData('text/plain') })
  delete state.answer
</script>`

const NEXT = '<!doctype html><title>Next</title><h1>You arrived</h1>'

const FRAME = `<!doctype html><title>Frame</title>
<button onclick="this.textContent = 'Frame clicked'">Inside the frame</button>`

const html = (body: string): Response =>
  new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } })

export const startSite = () => {
  const cross = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => html(FRAME) })
  const main = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    idleTimeout: 60,
    fetch: (request) => {
      const { pathname } = new URL(request.url)
      if (pathname === '/hang') return new Promise<Response>(() => undefined)
      if (pathname === '/report') {
        return new Response('a,b\n1,2\n', {
          headers: { 'content-disposition': 'attachment; filename="report.csv"' },
        })
      }
      if (pathname === '/next') return html(NEXT)
      return html(PAGE.replace('__CROSS__', `http://localhost:${cross.port}`))
    },
  })
  return {
    url: (path: string) => `http://127.0.0.1:${main.port}${path}`,
    stop: async (): Promise<void> => {
      await main.stop(true)
      await cross.stop(true)
    },
  }
}

export type Site = ReturnType<typeof startSite>
