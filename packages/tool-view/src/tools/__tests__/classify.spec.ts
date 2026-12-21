import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'

import { ECallState } from '../../tool-runs'
import { classify } from '../classify'
import { EDetail, EGather, EToolClass } from '../kinds'
import { aCall, aShell, CWD } from './fixture'

const reading = (call: Parameters<typeof classify>[0]['call']) => classify({ call, cwd: CWD })

describe('what a shell command counts as', () => {
  it('reads a file however the read was spelled', () => {
    const shell = reading(aShell({ command: "sed -n '1,60p' src/ui/theme.ts", stdout: 'a\nb' }))

    expect(shell.klass).toBe(EToolClass.Gathered)
    expect(shell.gather).toBe(EGather.Read)
  })

  it('searches when the line greps, even behind an echo', () => {
    const shell = reading(
      aShell({ command: 'echo "=== hits ===" && grep -rn useClickRegion src', stdout: 'x' }),
    )

    expect(shell.gather).toBe(EGather.Search)
  })

  it('takes the EARLIEST recognised stage, so a trailing wc does not outrank a leading ls', () => {
    const shell = reading(aShell({ command: 'ls docs && wc -l docs/*.md', stdout: 'x' }))

    expect(shell.gather).toBe(EGather.List)
  })

  it('falls back to a plain command when it recognises nothing', () => {
    expect(reading(aShell({ command: 'nixify --frobnicate' })).gather).toBe(EGather.Run)
  })

  it('ignores the cd it was prefixed with', () => {
    const shell = reading(aShell({ command: 'cd /repo/apps/tui && cat CLAUDE.md', stdout: 'a' }))

    expect(shell.gather).toBe(EGather.Read)
  })
})

describe('the commands worth naming', () => {
  it('reads a test tally out of the output', () => {
    const tests = reading(aShell({ command: 'bun test', stdout: '\n 1761 pass\n 0 fail\n' }))

    expect(tests.klass).toBe(EToolClass.Command)
    expect(tests.line).toBe('Tests — 1,761 pass')
    expect(tests.note).toBe('green')
    expect(tests.detail).toBe(EDetail.Tests)
  })

  it('says how many failed when any did', () => {
    const tests = reading(aShell({ command: 'bun test', stdout: '\n 12 pass\n 3 fail\n' }))

    expect(tests.line).toBe('Tests — 12 pass, 3 fail')
    expect(tests.note).toBe('failed')
  })

  it('calls a clean typecheck clean', () => {
    expect(reading(aShell({ command: 'bunx tsc --noEmit' })).line).toBe('Typecheck clean')
  })

  it('counts the errors when a typecheck is not', () => {
    const failed = reading(
      aShell({
        command: 'bunx tsc --noEmit',
        stdout: 'a.ts(1,1): error TS2339: x\nb.ts(2,2): error TS2345: y',
        exitCode: 2,
      }),
    )

    expect(failed.line).toBe('Typecheck — 2 errors')
  })

  it('names where a push went', () => {
    expect(reading(aShell({ command: 'git push origin main' })).line).toBe('Pushed to origin/main')
  })

  it('quotes what a commit said', () => {
    expect(reading(aShell({ command: "git commit -m 'fix(tui): a thing'" })).line).toContain(
      'fix(tui): a thing',
    )
  })

  it('prefers the model’s description to the command it describes', () => {
    const shell = reading(
      aShell({
        command: "python3 - <<'PY'\nimport pathlib\nPY",
        description: 'Rename wide to roomy',
      }),
    )

    expect(shell.line).toBe('Rename wide to roomy')
  })
})

describe('the tools that are not bash', () => {
  it('gives a read its path in a list and a sentence on its own', () => {
    const read = reading(
      aCall({ name: 'read', input: { path: `${CWD}/src/ui/theme.ts` }, output: { lines: 210 } }),
    )

    expect(read.line).toBe('src/ui/theme.ts')
    expect(read.alone).toBe('Read src/ui/theme.ts')
    expect(read.note).toBe('210 l')
    expect(read.metric).toBe(210)
    expect(read.detail).toBe(EDetail.File)
  })

  it('shows the path the tool resolved rather than the one the model typed', () => {
    const read = reading(
      aCall({
        name: 'read',
        input: { path: '$TMPDIR/handoff-env-tier-filling.md' },
        output: {
          path: '/var/folders/zw/zwq586mj7xgc4xh3yt11cbrc0000gn/T/handoff-env-tier-filling.md',
          lines: 118,
        },
      }),
    )

    expect(read.line).toBe(
      '/var/folders/zw/zwq586mj7xgc4xh3yt11cbrc0000gn/T/handoff-env-tier-filling.md',
    )
    expect(read.alone).toBe(
      'Read /var/folders/zw/zwq586mj7xgc4xh3yt11cbrc0000gn/T/handoff-env-tier-filling.md',
    )
  })

  it('keeps the resolved path relative when the read landed inside the project', () => {
    const read = reading(
      aCall({
        name: 'read',
        input: { path: '~/elsewhere/theme.ts' },
        output: { path: `${CWD}/src/ui/theme.ts`, lines: 210 },
      }),
    )

    expect(read.line).toBe('src/ui/theme.ts')
  })

  it('counts a grep in matches', () => {
    const grep = reading(
      aCall({
        name: 'grep',
        input: { pattern: 'useClickRegion' },
        output: { matches: ['a', 'b'] },
      }),
    )

    expect(grep.gather).toBe(EGather.Search)
    expect(grep.note).toBe('2 matches')
  })

  it('takes an edit out of the sentence and shows its diff', () => {
    const edit = reading(
      aCall({
        name: 'edit',
        output: {
          path: `${CWD}/src/a.ts`,
          diff: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,2 @@\n one\n+two\n',
        },
      }),
    )

    expect(edit.klass).toBe(EToolClass.Change)
    expect(edit.line).toBe('Edited src/a.ts')
    expect(edit.note).toBe('+1 −0')
    expect(edit.detail).toBe(EDetail.Diff)
  })

  it('reads a multi-edit as an edit, several hunks and all', () => {
    const multi = reading(
      aCall({
        name: 'multi_edit',
        output: {
          path: `${CWD}/src/a.ts`,
          diff: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,2 @@\n one\n+two\n@@ -10,1 +10,2 @@\n ten\n+eleven\n',
        },
      }),
    )

    expect(multi.klass).toBe(EToolClass.Change)
    expect(multi.line).toBe('Edited src/a.ts')
    expect(multi.note).toBe('+2 −0')
    expect(multi.detail).toBe(EDetail.Diff)
  })

  it('says a write created rather than wrote when it did', () => {
    const write = reading(
      aCall({ name: 'write', output: { path: `${CWD}/src/new.ts`, created: true, bytes: 58 } }),
    )

    expect(write.line).toBe('Created src/new.ts')
    expect(write.note).toBe('new')
  })

  it('marks a shell nobody has heard from as quiet rather than as zero lines', () => {
    const watch = reading(aCall({ name: 'shell_output', input: { shellId: 'bash_1' }, output: {} }))

    expect(watch.gather).toBe(EGather.Watch)
    expect(watch.note).toBe('quiet')
  })

  it('names the skill it loaded, rather than saying only that a skill was called', () => {
    const loaded = reading(
      aCall({
        name: 'skill',
        input: { name: 'handoff' },
        output: {
          name: 'handoff',
          path: '/Users/dev/.agents/skills/handoff/SKILL.md',
          text: 'one\ntwo\nthree',
        },
      }),
    )

    expect(loaded.line).toBe('Loaded the handoff skill')
    expect(loaded.note).toBe('3 l')
    expect(loaded.metric).toBe(3)
    expect(loaded.detail).toBe(EDetail.File)
  })

  it('names the skill on a refusal too, rather than leaving a bare tool name', () => {
    const refused = reading(
      aCall({
        name: 'skill',
        input: { name: 'tdd' },
        state: ECallState.Failed,
        note: 'no skill is named tdd',
      }),
    )

    expect(refused.line).toBe('Loaded the tdd skill')
    expect(refused.failed).toBe(true)
    expect(refused.note).toBe('failed')
    expect(refused.detail).toBe(EDetail.Reason)
  })

  it('gives an MCP tool its server and its own name, in words', () => {
    const external = reading(aCall({ name: 'mcp__linear__save_issue' }))

    expect(external.klass).toBe(EToolClass.External)
    expect(external.line).toBe('Linear Save issue')
    expect(external.mcp).toEqual({ server: 'Linear', key: 'linear', tool: 'Save issue' })
  })

  it('spells a known server by its brand and a handle in words, keeping the raw key', () => {
    const brand = reading(aCall({ name: 'mcp__posthog__query_run' }))
    const handle = reading(aCall({ name: 'mcp__google_calendar__list_events' }))
    const suffixed = reading(aCall({ name: 'mcp__linear-mcp__save_issue' }))

    expect(brand.mcp).toEqual({ server: 'PostHog', key: 'posthog', tool: 'Query run' })
    expect(handle.mcp).toEqual({
      server: 'Google Calendar',
      key: 'google_calendar',
      tool: 'List events',
    })
    expect(suffixed.mcp).toEqual({ server: 'Linear', key: 'linear-mcp', tool: 'Save issue' })
  })

  it('keeps a running MCP call on its own server and name', () => {
    const running = reading(
      aCall({ name: 'mcp__wispr-flow__search_meetings', state: ECallState.Pending }),
    )

    expect(running.line).toBe('Wispr Flow Search meetings')
    expect(running.mcp).toEqual({
      server: 'Wispr Flow',
      key: 'wispr-flow',
      tool: 'Search meetings',
    })
  })

  it('keeps a failed MCP call on the same line, marked failed rather than renamed', () => {
    const broken = reading(
      aCall({
        name: 'mcp__paper__get_guide',
        state: ECallState.Failed,
        note: 'connect timed out',
      }),
    )

    expect(broken.line).toBe('Paper Get guide')
    expect(broken.mcp).toEqual({ server: 'Paper', key: 'paper', tool: 'Get guide' })
    expect(broken.failed).toBe(true)
    expect(broken.note).toBe('failed')
    expect(broken.detail).toBe(EDetail.Reason)
  })

  it('says what a denial refused, and refuses to guess a measure', () => {
    const denied = reading(
      aCall({
        name: 'write',
        input: { path: `${CWD}/outside.ts` },
        state: ECallState.Denied,
        note: 'outside the workspace root',
      }),
    )

    expect(denied.line).toBe('Refused write outside.ts')
    expect(denied.note).toBe('denied')
    expect(denied.detail).toBe(EDetail.Reason)
  })

  it('opens a failed call onto the error the model was handed, not an empty panel', () => {
    const broken = reading(
      aCall({
        name: 'read',
        input: { path: `${CWD}/gone.ts` },
        state: ECallState.Failed,
        note: 'no file at /repo/gone.ts',
      }),
    )

    expect(broken.line).toBe('gone.ts')
    expect(broken.failed).toBe(true)
    expect(broken.note).toBe('failed')
    expect(broken.detail).toBe(EDetail.Reason)
  })

  it('leaves a call still running out of every claim about what it did', () => {
    const pending = reading(aCall({ name: 'read', state: ECallState.Pending }))

    expect(pending.note).toBe('')
    expect(pending.metric).toBeNull()
    expect(pending.detail).toBe(EDetail.None)
  })
})

describe('what a sub-agent call reads as', () => {
  it('names what the child was spawned to do, not the tool that spawned it', () => {
    const spawned = reading(
      aCall({
        name: 'agent_spawn',
        input: { agentType: 'explore', brief: 'find every call site', intent: 'vault audit' },
        output: { agentId: 'thr_child' },
      }),
    )

    expect(spawned.line).toBe('Spawned vault audit')
    expect(spawned.note).toBe('running')
    expect(spawned.klass).toBe(EToolClass.External)
  })

  it('falls back to the agent type when the spawn carried no intent', () => {
    const spawned = reading(
      aCall({ name: 'agent_spawn', input: { agentType: 'reviewer', brief: 'check this' } }),
    )

    expect(spawned.line).toBe('Spawned reviewer')
  })

  it('names the child a message, a resume and a stop were aimed at', () => {
    const said = reading(
      aCall({
        name: 'agent_say',
        input: { agentId: 'thr_child', text: 'go on' },
        output: {
          agentId: 'thr_child',
          queued: false,
          intent: 'vault audit',
          agentType: 'explore',
        },
      }),
    )
    const resumed = reading(
      aCall({
        name: 'agent_resume',
        input: { agentId: 'thr_child' },
        output: { agentId: 'thr_child', agentType: 'reviewer', intent: 'check the diff' },
      }),
    )
    const stopped = reading(
      aCall({
        name: 'agent_stop',
        input: { agentId: 'thr_child' },
        output: {
          agentId: 'thr_child',
          agentType: 'builder',
          intent: 'wire the port',
          status: EAgentStatus.Running,
        },
      }),
    )

    expect(said.line).toBe('Messaged vault audit')
    expect(resumed.line).toBe('Resumed check the diff')
    expect(stopped.line).toBe('Stopped wire the port')
  })

  it('cuts a long intent to a short handle instead of quoting it whole', () => {
    const said = reading(
      aCall({
        name: 'agent_say',
        input: { agentId: 'thr_child', text: 'go on' },
        output: {
          agentId: 'thr_child',
          queued: false,
          intent: 'Trace failed descend and retry path',
          agentType: 'explore',
        },
      }),
    )

    expect(said.line).toBe('Messaged Trace failed descend')
  })

  it('falls back to the id for a call logged before outputs carried the intent', () => {
    const said = reading(
      aCall({ name: 'agent_say', input: { agentId: 'thr_child', text: 'go on' } }),
    )
    const resumed = reading(aCall({ name: 'agent_resume', input: { agentId: 'thr_child' } }))

    expect(said.line).toBe('Messaged thr_child')
    expect(resumed.line).toBe('Resumed thr_child')
  })

  it('names the receiver of send_message instead of quoting its id', () => {
    const named = reading(
      aCall({
        name: 'send_message',
        input: { to: 'afe6915b-23f4-48ae-ae48-f871ff10c97a', text: 'go on' },
        output: {
          to: 'afe6915b-23f4-48ae-ae48-f871ff10c97a',
          name: 'Lexer rewrite',
          queued: false,
        },
      }),
    )
    const unnamed = reading(
      aCall({
        name: 'send_message',
        input: { to: 'parent', text: 'done' },
        output: { to: 'parent', queued: false },
      }),
    )

    expect(named.line).toBe('Messaged "Lexer rewrite"')
    expect(unnamed.line).toBe('Messaged the parent')
  })

  it('says a message to a busy child is waiting rather than running', () => {
    const queued = reading(
      aCall({
        name: 'agent_say',
        input: { agentId: 'thr_child', text: 'go on' },
        output: { agentId: 'thr_child', queued: true },
      }),
    )
    const woken = reading(
      aCall({
        name: 'agent_say',
        input: { agentId: 'thr_child', text: 'go on' },
        output: { agentId: 'thr_child', queued: false },
      }),
    )

    expect(queued.note).toBe('queued')
    expect(woken.note).toBe('running')
  })

  it('never says a stop left the child running', () => {
    const signalled = reading(
      aCall({
        name: 'agent_stop',
        input: { agentId: 'thr_child' },
        output: { agentId: 'thr_child', agentType: 'explore', status: EAgentStatus.Running },
      }),
    )
    const overAlready = reading(
      aCall({
        name: 'agent_stop',
        input: { agentId: 'thr_child' },
        output: { agentId: 'thr_child', agentType: 'explore', status: EAgentStatus.Finished },
      }),
    )

    expect(signalled.note).toBe('stopping')
    expect(overAlready.note).toBe('already done')
  })

  it('names the session an archive was aimed at, and says when it was already archived', () => {
    const archived = reading(
      aCall({
        name: 'archive_session',
        input: { sessionId: 'p1' },
        output: { sessionId: 'p1', name: 'Parser port', already: false },
      }),
    )
    const already = reading(
      aCall({
        name: 'archive_session',
        input: { sessionId: 'p1' },
        output: { sessionId: 'p1', name: 'Parser port', already: true },
      }),
    )

    expect(archived.line).toBe('Archived "Parser port"')
    expect(archived.note).toBe('done')
    expect(archived.klass).toBe(EToolClass.External)
    expect(already.line).toBe('Archived "Parser port"')
    expect(already.note).toBe('already archived')
  })

  it('counts what a listing found still running, not what it found at all', () => {
    const listed = reading(
      aCall({
        name: 'agent_list',
        output: {
          agents: [
            { agentId: 'a', status: EAgentStatus.Running },
            { agentId: 'b', status: EAgentStatus.Finished },
            { agentId: 'c', status: EAgentStatus.Failed },
          ],
        },
      }),
    )

    expect(listed.line).toBe('Checked on the sub-agents')
    expect(listed.note).toBe('1 running')
    expect(listed.metric).toBe(3)
  })

  it('does not call a listing of finished children running', () => {
    const listed = reading(
      aCall({
        name: 'agent_list',
        output: {
          agents: [
            { agentId: 'a', status: EAgentStatus.Finished },
            { agentId: 'b', status: EAgentStatus.Stopped },
          ],
        },
      }),
    )

    expect(listed.note).toBe('2 ended')
  })

  it('surfaces a child blocked on an approval ahead of the ones still working', () => {
    const listed = reading(
      aCall({
        name: 'agent_list',
        output: {
          agents: [
            { agentId: 'a', status: EAgentStatus.Running },
            { agentId: 'b', status: EAgentStatus.Blocked },
          ],
        },
      }),
    )

    expect(listed.note).toBe('1 blocked')
  })

  it('claims nothing about a listing whose entries carry no status', () => {
    const listed = reading(
      aCall({ name: 'agent_list', output: { agents: [{ agentId: 'a' }, { agentId: 'b' }] } }),
    )

    expect(listed.note).toBe('2 sub-agents')
  })

  it('says none when nothing has been spawned', () => {
    expect(reading(aCall({ name: 'agent_list', output: { agents: [] } })).note).toBe('none')
  })

  it('keeps a single-child spawn reading as the one child it named', () => {
    const one = reading(
      aCall({
        name: 'agent_spawn',
        input: { agentType: 'explore', brief: 'map the tui', intent: 'map the tui app structure' },
      }),
    )

    expect(one.line).toBe('Spawned map the tui')
    expect(one.note).toBe('running')
  })

  it('still names the child while the spawn is only pending', () => {
    const spawning = reading(
      aCall({
        name: 'agent_spawn',
        input: { agentType: 'explore', intent: 'vault audit' },
        state: ECallState.Pending,
      }),
    )

    expect(spawning.line).toBe('agent_spawn')
    expect(spawning.failed).toBe(false)
  })
})

describe('a call the model is still dictating', () => {
  it('names a write and opens onto the file as its content arrives', () => {
    const reading = classify({
      call: aCall({
        name: 'write',
        state: ECallState.Pending,
        input: { path: '/repo/docs/plans/notes.md', content: '# Is the ver' },
      }),
      cwd: CWD,
    })

    expect(reading.klass).toBe(EToolClass.Change)
    expect(reading.line).toBe('Writing docs/plans/notes.md')
    expect(reading.detail).toBe(EDetail.Created)
  })

  it('waits for the content before promising a panel there is nothing to fill', () => {
    const reading = classify({
      call: aCall({
        name: 'write',
        state: ECallState.Pending,
        input: { path: '/repo/docs/plans/notes.md' },
      }),
      cwd: CWD,
    })

    expect(reading.line).toBe('docs/plans/notes.md')
    expect(reading.detail).toBe(EDetail.None)
  })

  it('says the tool name until the arguments say anything at all', () => {
    const reading = classify({
      call: aCall({ name: 'write', state: ECallState.Pending }),
      cwd: CWD,
    })

    expect(reading.line).toBe('write')
    expect(reading.detail).toBe(EDetail.None)
  })

  it('names an edit and opens onto the replacement text as it arrives', () => {
    const reading = classify({
      call: aCall({
        name: 'edit',
        state: ECallState.Pending,
        input: { path: '/repo/src/ui/theme.ts', oldString: 'const a = 1', newString: 'const b' },
      }),
      cwd: CWD,
    })

    expect(reading.klass).toBe(EToolClass.Change)
    expect(reading.line).toBe('Editing src/ui/theme.ts')
    expect(reading.detail).toBe(EDetail.Created)
  })

  it('waits for the replacement text, which streams in after the text it replaces', () => {
    const reading = classify({
      call: aCall({
        name: 'edit',
        state: ECallState.Pending,
        input: { path: '/repo/src/ui/theme.ts', oldString: 'const a = 1' },
      }),
      cwd: CWD,
    })

    expect(reading.line).toBe('src/ui/theme.ts')
    expect(reading.detail).toBe(EDetail.None)
  })

  it('opens a command onto its terminal as the command arrives', () => {
    const reading = classify({
      call: aCall({
        name: 'bash',
        state: ECallState.Pending,
        input: { command: 'bun run build --prod', description: 'Build for production' },
      }),
      cwd: CWD,
    })

    expect(reading.klass).toBe(EToolClass.Command)
    expect(reading.line).toBe('Build for production')
    expect(reading.detail).toBe(EDetail.Terminal)
  })

  it('waits for the command before promising a terminal there is nothing to type into', () => {
    const reading = classify({
      call: aCall({ name: 'bash', state: ECallState.Pending, input: {} }),
      cwd: CWD,
    })

    expect(reading.line).toBe('bash')
    expect(reading.detail).toBe(EDetail.None)
  })
})

describe('the terminal a settled command opens onto', () => {
  it('gives an unrecognised command the terminal rather than a dim dump', () => {
    const shell = reading(aShell({ command: 'nixify --frobnicate', stdout: 'done' }))

    expect(shell.detail).toBe(EDetail.Terminal)
  })

  it('gives a folded read the same terminal when it is opened', () => {
    const shell = reading(aShell({ command: "sed -n '1,60p' src/ui/theme.ts", stdout: 'a\nb' }))

    expect(shell.gather).toBe(EGather.Read)
    expect(shell.detail).toBe(EDetail.Terminal)
  })

  it('gives a named command the terminal too', () => {
    const committed = reading(aShell({ command: "git commit -m 'fix(tui): a thing'" }))

    expect(committed.detail).toBe(EDetail.Terminal)
  })

  it('names the shell a command became instead of reporting an exit it never had', () => {
    const moved = reading(
      aCall({
        name: 'bash',
        input: { command: 'bun test', description: 'Run the suite' },
        output: {
          command: 'bun test',
          description: 'Run the suite',
          backgrounded: true,
          shellId: 'shell-1a2b3c4d',
          stdout: 'compiling\n',
        },
      }),
    )

    expect(moved.line).toBe('Run the suite')
    expect(moved.note).toBe('shell-1a2b3c4d')
    expect(moved.failed).toBe(false)
    expect(moved.detail).toBe(EDetail.Terminal)
  })
})

describe('what an advisor call reads as', () => {
  it('names the second opinion it asked for, and opens onto the advice', () => {
    const asked = reading(
      aCall({
        name: 'advisor',
        input: { question: 'is this the right seam?' },
        output: { advice: 'Yes, but move the port.' },
      }),
    )

    expect(asked.klass).toBe(EToolClass.External)
    expect(asked.line).toBe('Asked the advisor')
    expect(asked.note).toBe('done')
    expect(asked.failed).toBe(false)
    expect(asked.detail).toBe(EDetail.Output)
  })

  it('says it is still asking while the call runs', () => {
    const running = reading(aCall({ name: 'advisor', state: ECallState.Pending }))

    expect(running.line).toBe('Asking the advisor')
    expect(running.note).toBe('')
    expect(running.failed).toBe(false)
  })

  it('marks a failed call failed and still opens onto its output', () => {
    const broken = reading(
      aCall({ name: 'advisor', state: ECallState.Failed, note: 'The advisor timed out.' }),
    )

    expect(broken.line).toBe('Asked the advisor')
    expect(broken.failed).toBe(true)
    expect(broken.note).toBe('failed')
    expect(broken.detail).toBe(EDetail.Output)
  })
})

describe('what a browser call reads as outside its tab card', () => {
  it('names the tab host rather than the tool name', () => {
    const call = reading(
      aCall({
        name: 'browser',
        input: { action: 'click', tabId: 'tab-1' },
        output: { ok: true, message: 'clicked', tabId: 'tab-1', host: 'dashboard.stripe.com' },
      }),
    )

    expect(call.klass).toBe(EToolClass.External)
    expect(call.line).toBe('dashboard.stripe.com')
    expect(call.note).toBe('done')
    expect(call.detail).toBe(EDetail.Output)
  })

  it('never lets a path or query stand in for the host', () => {
    const call = reading(
      aCall({
        name: 'browser',
        input: { action: 'navigate', url: 'https://x.test/account?token=secret' },
        output: { ok: true, message: 'opened', host: 'x.test/account?token=secret' },
      }),
    )

    expect(call.line).toBe('x.test')
  })

  it('falls back to plain words, and marks a refused call failed', () => {
    expect(reading(aCall({ name: 'browser', input: { action: 'click' } })).line).toBe(
      'Used the browser',
    )
    expect(
      reading(
        aCall({
          name: 'browser',
          input: { action: 'click' },
          output: { ok: false, message: 'The browser is not available.' },
          state: ECallState.Failed,
          note: 'The browser is not available.',
        }),
      ).failed,
    ).toBe(true)
    expect(
      reading(
        aCall({
          name: 'browser',
          input: { action: 'click' },
          output: { ok: false, message: 'The browser is not available.' },
        }),
      ).failed,
    ).toBe(true)
  })
})
