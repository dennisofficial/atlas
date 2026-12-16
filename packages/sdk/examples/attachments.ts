import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { anthropic } from '@ai-sdk/anthropic'
import { ETurnStatus, createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  systemPrompt: 'You read the screenshots and files the operator sends.',
})

const picture = resolve('screen.png')
const report = resolve('report.pdf')

const outcome = await agent.send({
  text: 'What does this screen show, and what does the report say about it?',
  requestId: 'ticket-482',
  images: [
    {
      path: picture,
      mediaType: 'image/png',
      data: (await readFile(picture)).toString('base64'),
      width: 1280,
      height: 800,
    },
  ],
  files: [
    {
      path: report,
      mediaType: 'application/pdf',
      filename: 'report.pdf',
      data: (await readFile(report)).toString('base64'),
    },
  ],
})

if (outcome.status !== ETurnStatus.Completed) {
  console.error('turn did not finish:', outcome.status)
  process.exitCode = 1
} else {
  console.log(outcome.text)
}
