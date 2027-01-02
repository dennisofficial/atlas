import { KEEPER_READY } from './protocol'
import { serveKeeper } from './server'

export const runKeeper = async (args: { home: string }): Promise<void> => {
  const serving = await serveKeeper({ home: args.home, env: process.env })
  await Bun.write(Bun.stdout, `${KEEPER_READY}\n`)
  if (!serving) process.exit(0)
}
