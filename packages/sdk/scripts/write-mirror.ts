import { join } from 'node:path'

import { COMP_AI_PACKAGE_NAME, writeMirror } from './mirror'

const out = process.argv[2]
if (out === undefined) throw new Error('usage: write-mirror.ts <out-dir>')

writeMirror({ dist: join(import.meta.dir, '..', 'dist'), out, name: COMP_AI_PACKAGE_NAME })
console.error(`wrote ${COMP_AI_PACKAGE_NAME} to ${out}`)
