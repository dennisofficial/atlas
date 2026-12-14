import { spawn } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { nativeImage } from 'electron'

import {
  chordCommandOf,
  frontmostCommandOf,
  mouseButtonCommandOf,
  pressCommandOf,
  typingCommandOf,
} from './input-commands.js'

const run = ({ command, args }) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: process.env })
    const out = []
    const err = []
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.stderr.on('data', (chunk) => err.push(chunk))
    child.on('error', reject)
    child.on('close', (code) =>
      resolve({ code, stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString() }),
    )
  })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function frameOf({ read, width, height }) {
  return {
    width,
    height,
    green: ({ x, y }) => read({ x: Math.round(x), y: Math.round(y) }).g,
    rgb: ({ x, y }) => read({ x: Math.round(x), y: Math.round(y) }),
  }
}

async function captureLinux(box) {
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'x11grab',
    '-video_size',
    `${box.width}x${box.height}`,
    '-i',
    `${process.env.DISPLAY}+${Math.round(box.x)},${Math.round(box.y)}`,
    '-frames:v',
    '1',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-',
  ]
  const { code, stdout, stderr } = await run({ command: 'ffmpeg', args })
  if (code !== 0 || stdout.length !== box.width * box.height * 3) {
    throw new Error(
      `x11grab capture failed (exit ${code}, ${stdout.length} bytes): ${stderr.trim()}`,
    )
  }
  const read = ({ x, y }) => {
    const at = (y * box.width + x) * 3
    return { r: stdout[at], g: stdout[at + 1], b: stdout[at + 2] }
  }
  return frameOf({ read, width: box.width, height: box.height })
}

async function captureDarwin(box, file) {
  const target = file ?? join(process.env.TMPDIR ?? '/tmp', `atlas-e2e-${Date.now()}.png`)
  const rect = [box.x, box.y, box.width, box.height].map((value) => Math.round(value)).join(',')
  const { code, stderr } = await run({
    command: 'screencapture',
    args: ['-x', '-o', '-R', rect, target],
  })
  if (code !== 0) {
    throw new Error(
      `screencapture failed (exit ${code}): ${stderr.trim() || 'grant Screen Recording permission to the terminal or CI runner'}`,
    )
  }
  const image = nativeImage.createFromPath(target)
  if (image.isEmpty()) throw new Error(`screencapture wrote no image to ${target}`)
  const bitmap = typeof image.toBitmap === 'function' ? image.toBitmap() : image.getBitmap()
  const size = image.getSize()
  const scale = size.width / box.width
  const read = ({ x, y }) => {
    const at = (Math.round(y * scale) * size.width + Math.round(x * scale)) * 4
    return { r: bitmap[at + 2], g: bitmap[at + 1], b: bitmap[at] }
  }
  if (file === undefined) rmSync(target, { force: true })
  return frameOf({ read, width: box.width, height: box.height })
}

export function createOsDriver({ platform, evidence }) {
  const shot = async ({ box, name }) => {
    let file
    if (evidence !== undefined && name !== undefined) {
      mkdirSync(evidence, { recursive: true })
      file = join(evidence, `${name}.png`)
    }
    if (platform === 'darwin') return captureDarwin(box, file)
    const frame = await captureLinux(box)
    if (file !== undefined) await saveLinuxPng(box, file)
    return frame
  }
  return { shot }
}

async function saveLinuxPng(box, file) {
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'x11grab',
    '-video_size',
    `${box.width}x${box.height}`,
    '-i',
    `${process.env.DISPLAY}+${Math.round(box.x)},${Math.round(box.y)}`,
    '-frames:v',
    '1',
    '-update',
    '1',
    '-y',
    file,
  ]
  const { code, stderr } = await run({ command: 'ffmpeg', args })
  if (code !== 0) throw new Error(`evidence capture failed: ${stderr.trim()}`)
}

const toScreen = (box, point) => ({
  x: Math.round(box.x + point.x),
  y: Math.round(box.y + point.y),
})

export function createInputDriver({ platform, box, keyboardTool }) {
  const settles = []
  const noteSettle = ({ action, stderr }) => {
    const match = /cleared after (\d+)ms with (\d+) re-posted/.exec(stderr)
    if (match === null) return
    settles.push({ action, ms: Number(match[1]), reposts: Number(match[2]) })
  }
  const click = async (point) => {
    const at = toScreen(box(), point)
    const result =
      platform === 'darwin'
        ? await run({ command: 'cliclick', args: [`c:${at.x},${at.y}`] })
        : await run({
            command: 'xdotool',
            args: ['mousemove', String(at.x), String(at.y), 'click', '1'],
          })
    if (result.code !== 0)
      throw new Error(`click failed at ${at.x},${at.y}: ${result.stderr.trim()}`)
    await sleep(120)
  }
  const hover = async (point) => {
    const at = toScreen(box(), point)
    const result =
      platform === 'darwin'
        ? await run({ command: 'cliclick', args: [`m:${at.x},${at.y}`] })
        : await run({ command: 'xdotool', args: ['mousemove', String(at.x), String(at.y)] })
    if (result.code !== 0)
      throw new Error(`hover failed at ${at.x},${at.y}: ${result.stderr.trim()}`)
  }
  const type = async (text) => {
    const result = await run(typingCommandOf({ platform, text, keyboardTool }))
    if (result.code !== 0) throw new Error(`type failed: ${result.stderr.trim()}`)
    noteSettle({ action: 'type', stderr: result.stderr })
    await sleep(120)
  }
  const press = async (key) => {
    const result = await run(pressCommandOf({ platform, key, keyboardTool }))
    if (result.code !== 0) throw new Error(`key ${key} failed: ${result.stderr.trim()}`)
    noteSettle({ action: `key ${key}`, stderr: result.stderr })
    await sleep(120)
  }
  const chord = async ({ key, shift, alt, control }) => {
    const result = await run(chordCommandOf({ platform, key, shift, alt, control, keyboardTool }))
    if (result.code !== 0) throw new Error(`chord ${key} failed: ${result.stderr.trim()}`)
    noteSettle({ action: `chord ${key}`, stderr: result.stderr })
    await sleep(120)
  }
  const mouseButton = async ({ button, point }) => {
    const at = toScreen(box(), point)
    const result = await run(
      mouseButtonCommandOf({ platform, button, x: at.x, y: at.y, keyboardTool }),
    )
    if (result.code !== 0)
      throw new Error(`mouse ${button} failed at ${at.x},${at.y}: ${result.stderr.trim()}`)
    await sleep(150)
  }
  const frontmostPid = async () => {
    if (platform !== 'darwin') return process.pid
    const result = await run(frontmostCommandOf({ keyboardTool }))
    if (result.code !== 0) throw new Error(`frontmost query failed: ${result.stderr.trim()}`)
    return Number(result.stdout.toString().trim())
  }
  return { click, hover, type, press, chord, mouseButton, frontmostPid, settles: () => settles }
}

export { sleep }
