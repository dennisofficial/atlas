import { defineMcpClientConnection } from '../../../../folder'

export default defineMcpClientConnection({
  url: 'https://mcp.example.test/mcp',
  headers: { authorization: 'Bearer FIXTURE' },
})
