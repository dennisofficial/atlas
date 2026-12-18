import { MAX_ROOM_MESSAGE_BYTES, MAX_ROOM_NAME_CHARS } from '@dltech/atlas-artifacts'

export const REALTIME_PATH = '/_atlas/realtime'

export const REALTIME_CLIENT_SCRIPT = `;(function () {
  var endpoint = '${REALTIME_PATH}'
  var maxRoomChars = ${MAX_ROOM_NAME_CHARS}
  var maxMessageBytes = ${MAX_ROOM_MESSAGE_BYTES}
  var minDelay = 500
  var maxDelay = 10000
  var atlas = window.atlas = window.atlas || {}
  var backoffOf = function (attempt) {
    var base = Math.min(maxDelay, minDelay * Math.pow(2, attempt))
    return Math.round(Math.min(maxDelay, base + Math.random() * base * 0.25))
  }
  var urlOf = function (room) {
    var scheme = location.protocol === 'https:' ? 'wss://' : 'ws://'
    return scheme + location.host + endpoint + '?room=' + encodeURIComponent(room)
  }
  var join = function (room) {
    if (typeof room !== 'string' || room.length === 0) throw new Error('realtime room is required')
    if (room.length > maxRoomChars) throw new Error('realtime room exceeds ' + maxRoomChars + ' characters')
    var handlers = { open: [], message: [], peers: [], close: [] }
    var socket = null
    var timer = null
    var attempts = 0
    var closed = false
    var opened = false
    var emit = function (type, value) {
      var list = handlers[type]
      for (var index = 0; index < list.length; index++) list[index](value)
    }
    var connect = function () {
      if (closed) return
      timer = null
      var next = new WebSocket(urlOf(room))
      socket = next
      next.onopen = function () {
        if (socket !== next) return
        attempts = 0
        opened = true
        emit('open')
      }
      next.onmessage = function (event) {
        if (socket !== next) return
        var frame = null
        try { frame = JSON.parse(event.data) } catch (error) { return }
        if (!frame || typeof frame !== 'object') return
        if (frame.type === 'message') emit('message', frame.data)
        else if (frame.type === 'peers' && typeof frame.count === 'number') emit('peers', frame.count)
      }
      next.onclose = function () {
        if (socket !== next) return
        socket = null
        if (opened) { opened = false; emit('close') }
        if (closed) return
        timer = setTimeout(connect, backoffOf(attempts))
        attempts = attempts + 1
      }
      next.onerror = function () {
        try { next.close() } catch (error) {}
      }
    }
    var retryNow = function () {
      if (closed || socket !== null) return
      if (timer !== null) { clearTimeout(timer); timer = null }
      attempts = 0
      connect()
    }
    var onVisible = function () {
      if (document.visibilityState === 'visible') retryNow()
    }
    window.addEventListener('online', retryNow)
    document.addEventListener('visibilitychange', onVisible)
    var send = function (data) {
      var text = JSON.stringify({ type: 'message', data: data })
      if (typeof text !== 'string') throw new Error('realtime message must be json')
      if (new TextEncoder().encode(text).length > maxMessageBytes) throw new Error('realtime message exceeds ' + maxMessageBytes + ' bytes')
      if (socket === null || socket.readyState !== 1) return false
      socket.send(text)
      return true
    }
    var close = function () {
      closed = true
      if (timer !== null) { clearTimeout(timer); timer = null }
      window.removeEventListener('online', retryNow)
      document.removeEventListener('visibilitychange', onVisible)
      var current = socket
      socket = null
      opened = false
      if (current !== null) current.close()
    }
    var on = function (type, handler) {
      if (!handlers[type]) throw new Error('unknown realtime event: ' + type)
      handlers[type].push(handler)
      return api
    }
    var api = { on: on, send: send, close: close }
    connect()
    return api
  }
  atlas.realtime = { join: join }
})()
`
