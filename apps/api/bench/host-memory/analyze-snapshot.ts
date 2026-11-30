import { readFileSync, writeFileSync } from 'node:fs'

import { analyzeSnapshot } from './snapshot-analysis'

const [input, output] = process.argv.slice(2)
if (input === undefined || output === undefined)
  throw new Error('usage: analyze-snapshot.ts <in> <out.json>')
const result = analyzeSnapshot(JSON.parse(readFileSync(input, 'utf8')))
writeFileSync(output, JSON.stringify(result, null, 2))
