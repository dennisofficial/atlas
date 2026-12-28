import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '../../agents/status'
import { EShellStatus } from '../../shells/status'
import { EMessageOrigin } from '../../events/body'
import { toCallId, toThreadId } from '../../events/ids'
import { chainBodies } from '../../record/checkpoint/__tests__/log-corpus'
import { ETurnCause } from '../../record/turns'
import type { RecordEventBody } from '../../record/event'
import { visibleEvents } from '../../record/visibility'
import { ESplitKind, splitWindowOf } from '../split-window'

const eventsOf = (bodies: RecordEventBody[]) => visibleEvents(chainBodies(bodies))

const said = (text: string): RecordEventBody => ({ type: 'user-said', text })

const reply = (text: string): RecordEventBody => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})

const turn = (turnId: string): RecordEventBody => ({
  type: 'turn-started',
  turnId,
  cause: ETurnCause.Input,
})

const finished = (prose: string): RecordEventBody => ({
  type: 'agent-ended',
  agentId: toThreadId('thread-child'),
  agentType: 'Explore',
  intent: 'find the router',
  status: EAgentStatus.Finished,
  prose,
  turns: 1,
  toolCalls: 0,
  relayed: false,
})

const woken = (): RecordEventBody => ({
  type: 'background-shell-ended',
  shellId: 'bash_1',
  command: 'bun test',
  status: EShellStatus.Exited,
  output: 'all green',
  droppedCharacters: 0,
  remainingCharacters: 0,
})

const kinds = (bodies: RecordEventBody[]) =>
  splitWindowOf(eventsOf(bodies)).points.map((p) => p.kind)

describe('a moment that holds a turn start and its operator message', () => {
  it('is one message point that shows the message, when the turn starts first', () => {
    const window = splitWindowOf(
      eventsOf([reply('I read the router.'), turn('two'), said('now the parser'), reply('on it')]),
    )

    expect(window.points).toHaveLength(1)
    expect(window.points[0]).toMatchObject({
      kind: ESplitKind.Message,
      seq: 3,
      arrived: 'now the parser',
      before: 'I read the router.',
      lastRequest: '',
    })
  })

  it('is one message point when the message comes before the turn start', () => {
    const window = splitWindowOf(
      eventsOf([reply('I read the router.'), said('now the parser'), turn('two'), reply('on it')]),
    )

    expect(window.points.map((point) => [point.kind, point.seq])).toEqual([[ESplitKind.Message, 2]])
  })

  it('drops the blind turn start so the operator message is the point', () => {
    const window = splitWindowOf(
      eventsOf([said('first'), reply('one'), turn('two'), said('second'), reply('two')]),
    )

    expect(window.points.map((point) => point.arrived)).toEqual(['first', 'second'])
    expect(window.points.filter((point) => point.kind === ESplitKind.Turn)).toEqual([])
  })

  it('makes one point of several operator messages that arrive together', () => {
    const window = splitWindowOf(
      eventsOf([said('first'), reply('one'), said('second'), said('and also this'), reply('two')]),
    )
    const messages = window.points.filter((point) => point.kind === ESplitKind.Message)

    expect(messages).toHaveLength(2)
    expect(messages[1]?.arrived).toBe('second\nand also this')
    expect(messages[1]?.seq).toBe(3)
  })
})

describe('a turn that starts without an operator message', () => {
  it('carries what woke the agent, and the notice that woke it is not a point of its own', () => {
    const window = splitWindowOf(
      eventsOf([said('go'), reply('one'), finished('found it'), turn('two'), reply('two')]),
    )
    const turns = window.points.filter((point) => point.kind === ESplitKind.Turn)

    expect(turns).toHaveLength(1)
    expect(turns[0]).toMatchObject({ seq: 4, arrived: 'a sub-agent finished: found it' })
    expect(
      kinds([said('go'), reply('one'), finished('found it'), turn('two'), reply('two')]),
    ).toEqual([ESplitKind.Message, ESplitKind.Turn])
  })

  it('takes a notice that arrives after the turn started into the same wake', () => {
    const bodies = [
      said('go'),
      reply('one'),
      turn('two'),
      woken(),
      finished('found it'),
      reply('two'),
    ]
    const turns = splitWindowOf(eventsOf(bodies)).points.filter(
      (point) => point.kind === ESplitKind.Turn,
    )

    expect(turns).toHaveLength(1)
    expect(turns[0]?.arrived).toBe(
      'a background command ended: all green; a sub-agent finished: found it',
    )
    expect(kinds(bodies).includes(ESplitKind.Notice)).toBe(false)
  })

  it('makes one notice point of the notices the agent worked through', () => {
    const bodies = [
      said('go'),
      reply('one'),
      finished('found it'),
      {
        type: 'tool-called',
        name: 'bash',
        callId: toCallId('call-1'),
        ordinal: 0,
      } satisfies RecordEventBody,
      woken(),
      reply('two'),
    ]
    const notices = splitWindowOf(eventsOf(bodies)).points.filter(
      (point) => point.kind === ESplitKind.Notice,
    )

    expect(notices).toHaveLength(1)
    expect(notices[0]?.seq).toBe(3)
    expect(notices[0]?.arrived).toBe(
      'a sub-agent finished: found it; a background command ended: all green',
    )
  })

  it('does not offer a turn start before the agent has said anything', () => {
    const bodies = [turn('one'), finished('found it'), reply('one')]

    expect(kinds(bodies).includes(ESplitKind.Turn)).toBe(false)
  })
})

describe('the reply a point carries', () => {
  it('is the reply the agent said just before it, not one from before the turn start', () => {
    const bodies = [
      said('go'),
      reply('one'),
      turn('two'),
      said('more'),
      reply('two'),
      turn('three'),
    ]
    const last = splitWindowOf(eventsOf(bodies)).points.at(-1)

    expect(last?.kind).toBe(ESplitKind.Turn)
    expect(last?.before).toBe('two')
  })

  it('is carried when a teammate message starts the work', () => {
    const bodies = [
      reply('one'),
      {
        type: 'user-said',
        via: EMessageOrigin.PeerAgent,
        text: 'the migration is green',
      } satisfies RecordEventBody,
      reply('two'),
    ]
    const notice = splitWindowOf(eventsOf(bodies)).points.find(
      (point) => point.kind === ESplitKind.Notice,
    )

    expect(notice?.arrived).toBe('a teammate sent: the migration is green')
    expect(notice?.before).toBe('one')
  })
})
