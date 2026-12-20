import type { ReferenceGroupProse } from './reference-prose-types'

export const remoteTailGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Remote tail, fetch and errors',
    intro:
      'A live tail that follows your own store survives a server restart. `storedTail` polls the rows after a store cursor and hands them to `eventSource`, and the clients throw typed errors, so a caller branches on a status instead of parsing a message.',
    entries: [
      {
        name: 'RemoteStoredEvent',
        summary: 'One event with the position the store gave it, so a reader can resume there.',
        members: {
          cursor: 'A number that only grows in the order the store ingested the events.',
          event: 'The event itself.',
        },
      },
      {
        name: 'RemoteFetch',
        summary:
          'A `fetch` implementation: `(input, init) => Promise<Response>`. A runtime’s own `fetch` fits it, extra properties and all, so a shim does not need a cast.',
      },
      {
        name: 'StoredTailOptions',
        summary: 'What `storedTail` reads and how often.',
        members: {
          read: 'The rows your store holds after `after`, oldest first. The tail reads it again on every poll.',
          intervalMs:
            'How long to wait before reading again when the store had nothing new. Defaults to 1000 ms.',
          signal: 'Ends the tail, for example on the request’s abort signal.',
          wait: 'Replace the wait between reads, for tests.',
        },
      },
      {
        name: 'storedTail',
        summary:
          'A live tail that reads your own store after a cursor, so it keeps working after the server restarts and on every request of a serverless deployment. It returns the `live` function `eventSource` takes; the tail reads immediately, then every `intervalMs` while the store is quiet, and again immediately while rows keep coming.',
        members: {
          options: 'The store read, the poll interval and the abort signal.',
        },
      },
      {
        name: 'RemoteHttpError',
        summary:
          'A remote request that answered with a status the client could not use: `status` and `url` say which.',
        members: {
          status: 'The status the request answered.',
          url: 'The URL the request went to.',
        },
      },
      {
        name: 'RemoteStreamEndedError',
        summary:
          'The server has no live run for the stream, so the message cannot be delivered: `enqueueRemote` answered 404. A 404 also means the URL is wrong, so branch on this only when the URL is known.',
      },
    ],
  },
]
