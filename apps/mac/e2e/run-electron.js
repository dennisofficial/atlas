import { spawn } from 'node:child_process'

const APP = `${import.meta.dirname}/..`

export async function runElectron(main) {
  const { default: electronPath } = await import('electron')
  const flags = process.getuid?.() === 0 ? ['--no-sandbox'] : []
  const args = [...flags, main]
  const child =
    process.platform === 'linux' && process.env.DISPLAY === undefined
      ? spawn('xvfb-run', ['-a', '-s', '-screen 0 1280x900x24', electronPath, ...args], {
          cwd: APP,
        })
      : spawn(electronPath, args, { cwd: APP })
  const out = []
  const err = []
  child.stdout.on('data', (chunk) => out.push(chunk))
  child.stderr.on('data', (chunk) => err.push(chunk))
  const timer = setTimeout(() => child.kill('SIGKILL'), 120_000)
  const code = await new Promise((resolve) => child.on('close', resolve))
  clearTimeout(timer)
  const stdout = Buffer.concat(out).toString()
  const line = stdout
    .split('\n')
    .filter((entry) => entry.startsWith('RESULT '))
    .at(-1)
  if (line === undefined) {
    throw new Error(`electron printed no RESULT (exit ${code})\n${stdout}\n${Buffer.concat(err)}`)
  }
  return JSON.parse(line.slice('RESULT '.length))
}
