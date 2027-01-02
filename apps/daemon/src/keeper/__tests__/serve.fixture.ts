import { serveKeeper } from '../server'

const [home, count = '1'] = process.argv.slice(2)
if (home === undefined) throw new Error('a home is required')

const served = await Promise.all(
  Array.from({ length: Number(count) }, () => serveKeeper({ home, env: process.env })),
)
process.stdout.write(`${JSON.stringify(served)}\n`)
if (!served.includes(true)) process.exit(0)
