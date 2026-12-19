import { tool } from 'ai'
import { z } from 'zod'

export default tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => ({ city, condition: 'sunny' }),
})
