import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { parseArgs } from './cli'
import { loadResults, renderTables } from './report'

const options = parseArgs(process.argv.slice(2))
writeFileSync(
  join(options.out, 'tables.md'),
  renderTables(loadResults(join(options.out, 'results.jsonl'))),
)
