import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'bun:test'

const HERE = import.meta.dirname
const SRC_ROOT = path.join(HERE, '..', '..')
const API_ROOT = path.join(SRC_ROOT, '..')
const TEST_ROOT = path.join(API_ROOT, 'test')
const ADAPTER_ROOT = path.join(SRC_ROOT, '..', '..', 'packages', 'pods', 'src', 'sandbox')

const POD_NAME_LITERAL = /['"`]atlas-v2-/

interface Finding {
  absolute: string
  file: string
  line: number
  text: string
}

function listTsFiles({ dir }: { dir: string }): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...listTsFiles({ dir: full }))
      continue
    }
    if (entry.name.endsWith('.ts')) files.push(full)
  }
  return files
}

const under = ({ file, dir }: { file: string; dir: string }): boolean =>
  file === dir || file.startsWith(`${dir}${path.sep}`)

const relativeTo = ({ file, root }: { file: string; root: string }): string =>
  path.relative(root, file).split(path.sep).join('/')

function findingsOf({ pattern }: { pattern: RegExp }): Finding[] {
  const files = [...listTsFiles({ dir: SRC_ROOT }), ...listTsFiles({ dir: TEST_ROOT })]
  return files.flatMap((file) => {
    const lines = readFileSync(file, 'utf8').split('\n')
    return lines.flatMap((text, index) =>
      pattern.test(text)
        ? [
            {
              absolute: file,
              file: relativeTo({ file, root: API_ROOT }),
              line: index + 1,
              text: text.trim(),
            },
          ]
        : [],
    )
  })
}

const describeFindings = (findings: readonly Finding[]): string =>
  findings.map((finding) => `  ${finding.file}:${finding.line}\n    ${finding.text}`).join('\n')

const SELF = path.join(HERE, 'port-boundary.spec.ts')

const inSandboxAdapter = (finding: Finding): boolean =>
  finding.absolute === SELF || under({ file: finding.absolute, dir: ADAPTER_ROOT })

describe('sandbox port boundary', () => {
  it('keeps the pod sandbox name format inside the sandbox adapters', () => {
    const fresh = findingsOf({ pattern: POD_NAME_LITERAL }).filter(
      (finding) => !inSandboxAdapter(finding),
    )

    expect(
      fresh,
      `a name format belongs to the adapter that owns it (pods/src/sandbox/sandbox-names.ts); every caller uses a pod session id:\n${describeFindings(fresh)}`,
    ).toEqual([])
  })
})
