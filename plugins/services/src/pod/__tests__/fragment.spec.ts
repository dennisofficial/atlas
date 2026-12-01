import { describe, expect, it } from 'bun:test'

import { ServicesFragment } from '../fragment'

const textOf = () => new ServicesFragment().text()

describe('ServicesFragment', () => {
  it('tells the agent to start a long-running process by declared name', () => {
    const text = textOf()
    expect(text).toContain('.atlas/services.yaml')
    expect(text).toContain('`service` action `start` and `name`')
    expect(text).toContain('instead of running it ad hoc')
  })

  it('allows a command only for a one-off', () => {
    expect(textOf()).toContain('`command` only for a one-off')
  })

  it('forbids holding a server alive from bash', () => {
    const text = textOf()
    expect(text).toContain('nohup')
    expect(text).toContain('`background: true`')
    expect(text).toContain('timeoutMs')
    expect(text).toContain('Never keep a server alive')
  })

  it('names the bash field the agent has, not the one it does not', () => {
    expect(textOf()).not.toContain('runInBackground')
  })

  it('leaves the lifecycle and the parameters to the service tool description', () => {
    const text = textOf()
    expect(text).not.toContain('runningOnly')
    expect(text).not.toContain('process group')
    expect(text).not.toContain('once it answers')
  })
})
