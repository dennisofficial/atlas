import { describe, expect, it } from 'bun:test'

import {
  EAgentStatus,
  EAttachmentStore,
  toThreadId,
  type Attachment,
  type SaidUpload,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { PodCrew, SubagentSaid } from '@dltech/atlas-plugin-sdk'

import { podMessagesOf } from '../../pod-messages'
import { inboxInputOf } from '../child-message'
import { messagePayloadOf } from '../child-reports'

const UPLOAD: SaidUpload = {
  uploadId: 'u1',
  pathname: 'uploads/user-1/u1/shot.png',
  name: 'shot.png',
  size: 12,
  mediaType: 'image/png',
}

const ATTACHMENT: Attachment = {
  id: 'u1',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 12,
  content: {
    store: EAttachmentStore.Upload,
    uploadId: 'u1',
    pathname: 'uploads/user-1/u1/shot.png',
  },
}

type SaidArgs = {
  agentId: string
  text: string
  clientId?: string | undefined
  attachments?: readonly Attachment[] | undefined
}

type ReportArgs = {
  text: string
  clientId?: string | undefined
  attachments?: readonly Attachment[] | undefined
}

const snapshotOf = (agentId: string) => ({
  agentId: toThreadId(agentId),
  agentType: 'general-purpose',
  intent: 'take the parser',
  status: EAgentStatus.Running,
  turns: 0,
  toolCalls: 0,
  startedAt: '2026-11-22T10:00:00.000Z',
})

const crewOf = (args: {
  said: SaidArgs[]
  reported: ReportArgs[]
  replies?: (said: SaidArgs) => SubagentSaid | undefined
}): PodCrew => ({
  spawn: async () => {
    throw new Error('this rig spawns nothing')
  },
  say: async (said) => {
    args.said.push(said)
    return args.replies === undefined ? undefined : args.replies(said)
  },
  stop: async () => {
    throw new Error('this rig stops nothing')
  },
  resume: async () => {
    throw new Error('this rig resumes nothing')
  },
  setModel: async () => false,
  list: () => [],
  report: async (report) => {
    args.reported.push(report)
    return snapshotOf('a2')
  },
})

type PeerParams = Parameters<ControlPlane['messagePeer']>[0]
type SpawnerParams = Parameters<ControlPlane['reportToSpawner']>[0]

const planeOf = (args: {
  peer: PeerParams[]
  reported: SpawnerParams[]
}): Pick<ControlPlane, 'messagePeer' | 'reportToSpawner'> => ({
  messagePeer: async (params) => {
    args.peer.push(params)
    return { inboxId: 1, title: null }
  },
  reportToSpawner: async (params) => {
    args.reported.push(params)
    return { inboxId: 1 }
  },
})

const uploadOf = (uploads: string[][]) => async (args: { paths: readonly string[] }) => {
  uploads.push([...args.paths])
  return [UPLOAD]
}

describe('a message that carries files', () => {
  it('puts the uploaded files on a message to a sibling as canonical attachments', async () => {
    const said: SaidArgs[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      selfAgentId: 'a2',
      crew: crewOf({
        said,
        reported: [],
        replies: (sent) => ({ queued: false, snapshot: snapshotOf(sent.agentId) }),
      }),
      plane: planeOf({ peer: [], reported: [] }),
      uploadMessageFiles: uploadOf([]),
    })

    await messages.send({ to: 'a1', text: 'the shot', files: ['shot.png'] })

    expect(said).toEqual([{ agentId: 'a1', text: 'the shot', attachments: [ATTACHMENT] }])
  })

  it('carries the attachments to a session of the same user', async () => {
    const peer: PeerParams[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer, reported: [] }),
      uploadMessageFiles: uploadOf([]),
    })

    await messages.send({ to: 'session-2', text: 'the shot', files: ['shot.png'] })

    expect(peer).toEqual([
      {
        fromSessionId: 'session-1',
        toSessionId: 'session-2',
        text: 'the shot',
        attachments: [ATTACHMENT],
      },
    ])
  })

  it('carries the attachments to the spawner of a session', async () => {
    const reported: SpawnerParams[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer: [], reported }),
      uploadMessageFiles: uploadOf([]),
    })

    await messages.send({ to: 'parent', text: 'the shot', files: ['shot.png'] })

    expect(reported).toEqual([
      { sessionId: 'session-1', text: 'the shot', attachments: [ATTACHMENT] },
    ])
  })

  it('carries the attachments to the parent of a sub-agent', async () => {
    const reported: ReportArgs[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      selfAgentId: 'a2',
      crew: crewOf({ said: [], reported }),
      plane: planeOf({ peer: [], reported: [] }),
      uploadMessageFiles: uploadOf([]),
    })

    await messages.send({ to: 'parent', text: 'the shot', files: ['shot.png'] })

    expect(reported).toEqual([{ text: 'the shot', attachments: [ATTACHMENT] }])
  })

  it('keeps the message text and sends no attachments when it names no files', async () => {
    const peer: PeerParams[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer, reported: [] }),
    })

    await messages.send({ to: 'session-2', text: 'hello' })

    expect(peer).toEqual([{ fromSessionId: 'session-1', toSessionId: 'session-2', text: 'hello' }])
  })

  it('reads the files with the stable receipt key of the call, so a replay reuses the bytes', async () => {
    const keys: (string | undefined)[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer: [], reported: [] }),
      step: async () => ({ key: 'host.1.messages.h0', replayed: false }),
      uploadMessageFiles: async (args) => {
        keys.push(args.key)
        return [UPLOAD]
      },
    })

    await messages.send({ to: 'session-2', text: 'the shot', files: ['shot.png'] })

    expect(keys).toEqual(['host.1.messages.h0'])
  })

  it('refuses the files instead of delivering the message when the upload fails', async () => {
    const peer: PeerParams[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer, reported: [] }),
      uploadMessageFiles: async () => {
        throw new Error('shot.png is not a file')
      },
    })

    expect(await messages.send({ to: 'session-2', text: 'x', files: ['shot.png'] })).toEqual({
      refused: 'shot.png is not a file',
    })
    expect(peer).toEqual([])
  })

  it('reads an upload failure that is not an Error as the string it becomes', async () => {
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer: [], reported: [] }),
      uploadMessageFiles: async () => {
        throw { message: 'nope' }
      },
    })

    expect(await messages.send({ to: 'session-2', text: 'x', files: ['shot.png'] })).toEqual({
      refused: '[object Object]',
    })
  })

  it('refuses the files when this session cannot read them', async () => {
    const peer: PeerParams[] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer, reported: [] }),
    })

    expect(await messages.send({ to: 'session-2', text: 'x', files: ['shot.png'] })).toEqual({
      refused: 'this session cannot read the files to send',
    })
    expect(peer).toEqual([])
  })

  it('refuses a message to itself before it reads any file', async () => {
    const uploads: string[][] = []
    const messages = podMessagesOf({
      sessionId: 'session-1',
      crew: crewOf({ said: [], reported: [] }),
      plane: planeOf({ peer: [], reported: [] }),
      uploadMessageFiles: uploadOf(uploads),
    })

    await messages.send({ to: 'session-1', text: 'x', files: ['shot.png'] })

    expect(uploads).toEqual([])
  })
})

describe('files on the inbox lanes', () => {
  it('carries canonical attachments on a message from the parent', () => {
    expect(
      JSON.parse(messagePayloadOf({ text: 'steer', attachments: [ATTACHMENT] })),
    ).toMatchObject({
      text: 'steer',
      attachments: [ATTACHMENT],
    })
    expect(inboxInputOf({ text: 'steer', attachments: [ATTACHMENT] }).kind).toBe('message')
  })

  it('carries canonical attachments on a message from a sibling', () => {
    const input = inboxInputOf({
      text: 'the shot',
      from: { agentId: toThreadId('a1'), agentType: 'general-purpose', intent: 'take the parser' },
      attachments: [ATTACHMENT],
    })

    expect(input.kind).toBe('event')
    expect(JSON.parse(input.payload).event).toMatchObject({
      type: 'agent-reported',
      prose: 'the shot',
      attachments: [ATTACHMENT],
    })
  })
})
