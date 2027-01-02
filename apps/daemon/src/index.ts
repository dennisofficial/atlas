import { KEEPER_FLAG } from './keeper/protocol'

const [flag, home] = process.argv.slice(2)

if (flag === KEEPER_FLAG && home !== undefined) {
  const { runKeeper } = await import('./keeper/main')
  await runKeeper({ home })
} else {
  await import('./daemon')
}
