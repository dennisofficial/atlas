const PRELUDE_STEPS = [
  /^\{ b=\/[\w/-]+\$\$-[a-f0-9]+; mkdir "\$b" && \{ echo 1 > "\$b\/memory\.oom\.group"; echo \$\$ > "\$b\/cgroup\.procs"; \}; \} 2>\/dev\/null$/,
  /^\{ echo -?\d+ > \/proc\/self\/oom_score_adj; \} 2>\/dev\/null$/,
  /^if command -v nice >\/dev\/null 2>&1; then d=\$\(\(\d+ - \$\(nice 2>\/dev\/null \|\| echo 0\)\)\); \[ "\$d" -gt 0 \] && exec nice -n "\$d" "\$@"; fi$/,
]
const EXEC_ARGS = 'exec "$@"'
const PLAIN_WORDS = /^[\w ./=:@%+,-]+$/
const SHELLS = new Set(['sh', 'bash', 'dash'])

const isPrelude = (script: string) => {
  const lines = script.split('\n')
  if (lines.pop() !== EXEC_ARGS) return false
  return lines.every((line) => PRELUDE_STEPS.some((step) => step.test(line)))
}

export function unwrapShell(params: { argv: string[]; basename: (path: string) => string }) {
  const { argv, basename } = params
  const [shell, flag, script] = argv
  if (!shell || flag !== '-c' || script === undefined) return argv
  if (!SHELLS.has(basename(shell))) return argv
  if (isPrelude(script)) return unwrapShell({ argv: argv.slice(4), basename })
  if (argv.length === 3 && PLAIN_WORDS.test(script)) return script.split(' ').filter(Boolean)
  return argv
}
