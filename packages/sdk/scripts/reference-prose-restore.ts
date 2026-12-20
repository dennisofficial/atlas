import type { ReferenceGroupProse } from './reference-prose-types'

export const restoreGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Chat restore',
    intro:
      '`restoreChat` turns a stored thread back into AI SDK UI messages, so a reloaded tab shows the conversation without another model call.',
    entries: [
      {
        name: 'restoreChat',
        summary:
          'Reads the committed thread and its status, and projects them into `messages` for `useChat`, plus `pendingApproval` when a tool call still waits. It starts no turn and writes nothing.',
        members: {
          args: 'The agent whose thread is read, with the `RestoreChatOptions` opt-ins beside it.',
        },
      },
      {
        name: 'RestoreChatOptions',
        summary:
          'Choose which stored details to send to the UI. Review the pending input before you share a restored chat.',
        members: {
          includeReasoning:
            'Include the assistant’s reasoning parts. The model’s working is left out by default.',
          includeOtherLanes:
            'Include `user-said` rows from lanes other than the operator’s. Left out by default.',
          includeAttachments:
            'Include the images and files a user message carried, as file parts. Left out by default.',
          includeToolInputs:
            'Show all tool inputs, or only the ones a function chooses. By default only the input awaiting a decision is visible.',
          includeToolResults:
            'Use `true` for raw results and errors or a function to choose what to show. Defaults to hidden results and generic errors.',
        },
      },
      {
        name: 'RestoredToolInput',
        summary:
          'The tool call a function form of `includeToolInputs` inspects. Return the value to show, or `undefined` to withhold the input.',
        members: {
          callId: 'The tool call id, so one call is singled out.',
          toolName: 'The tool name, so one tool is singled out.',
          input:
            'The input the model sent, as stored. The returned value is redacted before it reaches the UI.',
        },
      },
      {
        name: 'RestoredChat',
        summary: 'What `restoreChat` reads from one thread.',
        members: {
          status: 'The thread’s status at the moment it was read.',
          messages: 'The thread as AI SDK UI messages, oldest first.',
          pendingApproval: 'The tool call that still waits for an answer, when one does.',
        },
      },
      {
        name: 'SdkInputError',
        summary:
          'An argument the SDK cannot read, such as a `send` payload with no text or an array that is not a stored thread. Its message names what was wrong, so a route can answer 400.',
      },
    ],
  },
]
