import { startFakePod, until } from '../fake-pod'

const pod = await startFakePod()
const calls = pod.calls
void calls.invoke({ key: 'abandoned', op: { op: 'stat', path: '/' } })
await until(() => pod.daemon.running.has('abandoned'))
calls.close()
await new Promise((resolve) => setTimeout(resolve, 100))
console.log('survived a fenced call nobody awaited')
