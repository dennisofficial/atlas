import { describe, expect, it } from 'bun:test'

import { EShellBar, shellBarOf } from '../shell-bar'

describe('shellBarOf', () => {
  it('uses the thread header on thread routes', () => {
    expect(shellBarOf('/threads/thr_1')).toBe(EShellBar.Thread)
    expect(shellBarOf('/threads/thr_1/')).toBe(EShellBar.Thread)
  })

  it('leaves the header to the page on factory routes', () => {
    expect(shellBarOf('/factory')).toBe(EShellBar.Page)
    expect(shellBarOf('/factory/p1')).toBe(EShellBar.Page)
    expect(shellBarOf('/factory/p1/jobs/r1')).toBe(EShellBar.Page)
    expect(shellBarOf('/factorysettings')).toBe(EShellBar.Global)
  })

  it('leaves the header to the page on routine routes', () => {
    expect(shellBarOf('/routines')).toBe(EShellBar.Page)
    expect(shellBarOf('/routines/rt_1')).toBe(EShellBar.Page)
    expect(shellBarOf('/routinesettings')).toBe(EShellBar.Global)
  })

  it('uses the global mobile bar everywhere else', () => {
    expect(shellBarOf('/threads')).toBe(EShellBar.Global)
    expect(shellBarOf('/threads/new')).toBe(EShellBar.Global)
    expect(shellBarOf('/projects')).toBe(EShellBar.Global)
    expect(shellBarOf('/projects/p1/settings')).toBe(EShellBar.Global)
  })
})
