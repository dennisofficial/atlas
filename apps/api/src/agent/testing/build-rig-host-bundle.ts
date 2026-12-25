import { bundleEntry } from './rig-host-bundle'

const [entry, outdir] = process.argv.slice(2)
if (entry === undefined || outdir === undefined) {
  throw new Error('usage: build-rig-host-bundle.ts <entry> <outdir>')
}
await bundleEntry({ entry, outdir })
