import { createAgent } from '@byatlas/agent-sdk'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-base'

const telemetry = new NodeSDK({
  serviceName: 'atlas-agent',
  traceExporter: new ConsoleSpanExporter(),
})
telemetry.start()

const agent = createAgent({
  model: 'anthropic/claude-opus-4.5',
  threadId: 'support-42',
  otel: { agentName: 'support-agent' },
})

const result = await agent.send('Summarise the open tickets.')
console.log(result.text)

await telemetry.shutdown()
