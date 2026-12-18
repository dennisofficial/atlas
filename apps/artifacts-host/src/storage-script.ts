import { securityHeaders } from './http-headers'
import { REALTIME_CLIENT_SCRIPT } from './realtime-script'

export const STORAGE_SCRIPT_PATH = '/_atlas/storage.js'

export const STORAGE_SCRIPT_CACHE_CONTROL = 'public, max-age=300'

export const STORAGE_SCRIPT_TAG = `<script src="${STORAGE_SCRIPT_PATH}"></script>`

const STORAGE_ROOT = '/_atlas/storage'

export const STORAGE_SCRIPT = `(function () {
  var root = '${STORAGE_ROOT}'
  var pathOf = function (key) { return root + '?key=' + encodeURIComponent(key) }
  var messageOf = async function (response) {
    var body = null
    try { body = await response.json() } catch (error) { body = null }
    if (body && typeof body.error === 'string') return body.error
    return 'storage request failed (' + response.status + ')'
  }
  var fail = async function (response) { throw new Error(await messageOf(response)) }
  var bodyOf = async function (response) {
    if (response.status === 404) return null
    if (!response.ok) return fail(response)
    return response.json()
  }
  window.atlas = window.atlas || {}
  window.atlas.storage = {
    get: async function (key) {
      var body = await bodyOf(await fetch(pathOf(key)))
      return body === null ? null : body.value
    },
    set: async function (key, value) {
      var response = await fetch(pathOf(key), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(value)
      })
      if (!response.ok) return fail(response)
      return response.json()
    },
    delete: async function (key) {
      var response = await fetch(pathOf(key), { method: 'DELETE' })
      if (!response.ok) return fail(response)
      var body = await response.json()
      return body.deleted === true
    },
    list: async function (prefix) {
      var query = prefix === undefined ? '' : '?prefix=' + encodeURIComponent(prefix)
      var response = await fetch(root + query)
      if (!response.ok) return fail(response)
      var body = await response.json()
      return body.entries
    }
  }
})()
${REALTIME_CLIENT_SCRIPT}`

export function storageScriptResponse({ request }: { request: Request }): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, {
      status: 405,
      headers: {
        ...securityHeaders(),
        'Cache-Control': 'no-store',
        Allow: 'GET, HEAD',
      },
    })
  }
  return new Response(request.method === 'HEAD' ? null : STORAGE_SCRIPT, {
    status: 200,
    headers: {
      ...securityHeaders(),
      'Cache-Control': STORAGE_SCRIPT_CACHE_CONTROL,
      'Content-Type': 'application/javascript; charset=utf-8',
    },
  })
}
