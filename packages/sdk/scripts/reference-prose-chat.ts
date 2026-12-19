import type { ReferenceGroupProse } from './reference-prose-types'

export const chatGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Chat SDK',
    intro:
      'Answer messages from Slack and other Chat SDK channels. `chatAgent` registers the handlers on your bot, maps each chat thread to one Atlas thread, streams the reply into the channel and turns a pending approval into Approve and Deny buttons. The `chat` package is an optional peer dependency.',
    entries: [
      {
        name: 'chatAgent',
        summary:
          'Registers the Chat SDK handlers that answer mentions, follow the thread and settle an approval.',
        members: {
          options: 'The bot and how to build an agent for each chat thread.',
        },
      },
      {
        name: 'ChatAgentOptions',
        summary: 'What `chatAgent` accepts.',
        members: {
          bot: 'The Chat SDK instance whose messages the agent answers.',
          agent: 'Builds one Atlas agent per chat thread.',
          redact:
            'Rewrite text before it reaches the channel. Defaults to the agent’s own redactor.',
          subscribe: 'Follow a thread after the first mention. Defaults to true.',
          approvals:
            'Offer Approve and Deny buttons when a tool call needs a person. Defaults to true. When false, the bridge posts a plain notice instead of buttons.',
          authorizeApproval:
            'Decide who may answer an approval. Defaults to the person whose message started the paused turn; with no recorded starter, the default denies.',
          maxAgents:
            'How many thread agents the bridge keeps before it closes the least recently used. Defaults to 100.',
          inbox: 'Write each message to the durable inbox, keyed by the platform message id.',
          onError: 'Receives a handler failure. Defaults to `console.error`.',
        },
      },
      {
        name: 'ChatUser',
        summary: 'The person who sent a message or pressed a button.',
        members: {
          userId: 'The platform user id.',
          userName: 'The platform handle.',
        },
      },
      {
        name: 'ChatApprovalRequest',
        summary: 'The call a person is asked to approve. Its text fields are already redacted.',
        members: {
          callId: 'The tool call the answer applies to.',
          toolName: 'The tool the call names, when the thread records it.',
          reason: 'The reason the model gave, when the thread records it.',
        },
      },
      {
        name: 'ChatAgentHandle',
        summary: 'What `chatAgent` returns.',
        members: {
          threadIdOf: 'The Atlas thread id for one Chat SDK thread.',
          agentFor: 'The agent for one Chat SDK thread, built on first use.',
        },
      },
      {
        name: 'ChatThread',
        summary: 'The part of a Chat SDK thread the bridge uses.',
        members: {
          id: 'The platform thread id.',
          post: 'Posts a message, a card or a stream into the thread.',
          subscribe: 'Follows the thread after the first mention.',
        },
      },
      {
        name: 'ChatMessage',
        summary: 'A Chat SDK message.',
        members: {
          type: 'The kind of message, such as a text message.',
          subject: 'The message content, when the channel provides it.',
        },
      },
      {
        name: 'ChatAction',
        summary: 'A Chat SDK action event, such as a button press.',
        members: {
          type: 'The action event type.',
        },
      },
      {
        name: 'ChatBot',
        summary:
          'A Chat SDK bot: the `Chat` instance, narrowed to the handlers the bridge registers.',
        members: {
          onAction: 'Registers the handler for the Approve and Deny button actions.',
        },
      },
      {
        name: 'chatThreadIdOf',
        summary:
          'The Atlas thread id for one Chat SDK thread: stable across a restart and across processes.',
        members: {
          thread: 'The chat thread, by its platform id.',
        },
      },
      {
        name: 'liveText',
        summary:
          'The agent’s text as it streams, one step separated from the next by a paragraph break.',
        members: {
          args: 'The agent to listen to and the redactor to apply.',
          agent: 'The agent whose text events are followed.',
          redact: 'Rewrites each text delta before it is posted.',
        },
      },
      {
        name: 'LiveText',
        summary: 'A live text stream, its state and its stop control.',
        members: {
          stream: 'Redacted text deltas as the model writes them. Ends at `turn-end`.',
          streamed: 'Whether any text reached the stream.',
          stop: 'Stop listening and end the stream.',
        },
      },
      {
        name: 'APPROVE_ACTION',
        summary: 'The action id of the Approve button.',
      },
      {
        name: 'DENY_ACTION',
        summary: 'The action id of the Deny button.',
      },
      {
        name: 'approvalCardOf',
        summary: 'The card with Approve and Deny buttons for one pending tool call.',
        members: {
          args: 'The call id and the reason to show.',
          callId: 'The tool call the answer applies to.',
          reason: 'The reason the tool gave, or an empty string.',
        },
      },
      {
        name: 'settleTurn',
        summary:
          'Replace the streamed message with the stored reply, then ask for a pending approval.',
        members: {
          args: 'The thread, the posted message and the turn result.',
          thread: 'The chat thread the reply belongs to.',
          sent: 'The streamed message to edit or delete.',
          result: 'The turn result.',
          redact: 'Rewrites the reply before it reaches the channel.',
          streamed: 'Whether text already reached the channel.',
          interactive:
            'Post Approve and Deny buttons. When false, post a plain notice that the tool will not run.',
        },
      },
    ],
  },
]
