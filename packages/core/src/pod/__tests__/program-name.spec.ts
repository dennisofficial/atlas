import { describe, expect, it } from 'bun:test'

import { programNameOf } from '../program-name'

describe('the program name of a shell command', () => {
  it('skips a cd to an absolute path and the pipe after the program', () => {
    expect(
      programNameOf(
        'cd /atlas/workspaces/atlas/.atlas/worktrees/dennis/catchup-fast/apps/api && bunx tsc --noEmit -p . 2>&1 | tail -15',
      ),
    ).toBe('tsc')
  })

  it('skips environment assignments and timeout wrappers', () => {
    expect(
      programNameOf(
        'cd /repo/apps/web && NODE_OPTIONS=--max-old-space-size=2048 timeout 900 bunx tsc -p .',
      ),
    ).toBe('tsc')
  })

  it('keeps the subcommand of a package runner', () => {
    expect(programNameOf('bun run --cwd apps/api bench:stream')).toBe('bun run')
    expect(programNameOf('bunx turbo run typecheck')).toBe('turbo run')
  })

  it('names a plain program by its basename', () => {
    expect(programNameOf('/usr/bin/python3 script.py')).toBe('python3')
  })

  it('names no program when nothing valid remains', () => {
    expect(programNameOf('cd /tmp')).toBe('other')
    expect(programNameOf('{')).toBe('other')
    expect(programNameOf('"$A"')).toBe('other')
  })

  it('strips grouping characters around a program', () => {
    expect(programNameOf('(cd /tmp && bun test)')).toBe('bun test')
    expect(programNameOf('(bun run typecheck)')).toBe('bun run')
    expect(programNameOf('(docker ps)')).toBe('docker ps')
    expect(programNameOf('(timeout 900 bunx tsc --noEmit)')).toBe('tsc')
  })

  it('strips quote characters around a program', () => {
    expect(programNameOf('ad.sh"')).toBe('ad.sh')
    expect(programNameOf('"dburl)"')).toBe('dburl')
  })

  it('strips a package version suffix from a program', () => {
    expect(programNameOf('eas-cli@latest build')).toBe('eas-cli')
    expect(programNameOf('eas-cli@27.11.0 build')).toBe('eas-cli')
    expect(programNameOf('agent-device@latest" open')).toBe('agent-device')
  })

  it('keeps only the program of a package runner given a quoted snippet', () => {
    expect(programNameOf(`bun 'import x'`)).toBe('bun')
    expect(programNameOf(`bun 'const app = await import("x")'`)).toBe('bun')
    expect(programNameOf('bun "console.log(Object.keys(await')).toBe('bun')
  })

  it('keeps only the program of a package runner given a script path', () => {
    expect(programNameOf('bun scripts/check-package-readmes.ts')).toBe('bun')
    expect(programNameOf('go /seed-preonboarding/tasks/preonboarding.md')).toBe('go')
  })

  it('reads the subcommand of git past a flag and its argument', () => {
    expect(
      programNameOf(
        'git -C /atlas/workspaces/ortho-backend-v3/.atlas/worktrees/dennis/seed status --short',
      ),
    ).toBe('git status')
  })

  it('names no program for a token that is not a program', () => {
    expect(programNameOf('center(){')).toBe('other')
    expect(programNameOf('$A" && echo hi')).toBe('echo')
  })
})
