import { chmod, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const FAKE_XVFB = `
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (name) => {
  try {
    return readFileSync(join(import.meta.dir, name), 'utf8')
  } catch {
    return ''
  }
}
appendFileSync(join(import.meta.dir, 'xvfb.starts'), process.pid + '\\n')
if (read('xvfb.mode') === 'exit') {
  console.error('Fatal server error: no screens found')
  process.exit(1)
}
console.log('7')
setInterval(() => undefined, 1000)
`

const FAKE_CHROME = `
import { appendFileSync, lstatSync, readFileSync, symlinkSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'

const here = import.meta.dir
const note = (name, line) => appendFileSync(join(here, name), line + '\\n')
const read = (name) => {
  try {
    return readFileSync(join(here, name), 'utf8')
  } catch {
    return ''
  }
}
const mode = read('chrome.mode')
const flag = (name) => process.argv.find((arg) => arg.startsWith(name + '='))?.slice(name.length + 1)
const profile = flag('--user-data-dir')
const port = Number(flag('--remote-debugging-port'))
note('chrome.starts', String(process.pid))
writeFileSync(join(here, 'chrome.argv'), JSON.stringify(process.argv.slice(2)))
writeFileSync(join(here, 'chrome.env'), JSON.stringify(process.env))
for (const name of ['SingletonLock', 'SingletonCookie', 'SingletonSocket', 'DevToolsActivePort']) {
  try {
    lstatSync(join(profile, name))
    note('chrome.stale', name)
  } catch {
    symlinkSync('/nowhere', join(profile, name))
  }
}
if (mode === 'exit') {
  console.error('[FATAL] cannot start')
  process.exit(1)
}
if (mode === 'flood') {
  writeSync(2, ('x'.repeat(99) + '\\n').repeat(500) + 'the last line\\n')
  process.exit(1)
}
if (mode === 'no-sandbox') {
  console.error('[FATAL:zygote_host_impl_linux.cc] No usable sandbox!')
  process.exit(1)
}
const url = 'ws://127.0.0.1:' + port + '/devtools/browser/' + crypto.randomUUID()
const listen = () => Bun.serve({
  port,
  hostname: '127.0.0.1',
  fetch: (request, server) =>
    server.upgrade(request) ? undefined : Response.json({ webSocketDebuggerUrl: url }),
  websocket: {
    message: (socket, text) => {
      const { id, method } = JSON.parse(String(text))
      note('chrome.asked', method)
      socket.send(JSON.stringify({ id, result: {} }))
      if (method === 'Browser.close') setTimeout(() => process.exit(0), 20)
    },
  },
})
if (mode !== 'silent') listen()
setInterval(() => {
  let outcome = 'taken'
  try {
    writeSync(2, 'noise '.repeat(10_000) + '\\n')
  } catch (error) {
    outcome = error.code
  }
  note('chrome.beats', outcome)
}, 20)
`

const wrapper = (script: string): string =>
  `#!/usr/bin/env bash\nexec -a "$0" '${process.execPath}' '${script}' "$@"\n`

export const writeFakeBinaries = async (root: string): Promise<void> => {
  for (const [binary, source] of [
    ['Xvfb', FAKE_XVFB],
    ['chrome', FAKE_CHROME],
  ] as const) {
    await writeFile(join(root, `${binary}.js`), source)
    await writeFile(join(root, binary), wrapper(join(root, `${binary}.js`)))
    await chmod(join(root, binary), 0o755)
  }
}
