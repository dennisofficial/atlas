import { MAX_ROOM_MESSAGE_BYTES, MAX_ROOM_NAME_CHARS } from '@dltech/atlas-artifacts'

import { ROOM_PING_FRAME, ROOM_PONG_FRAME } from './realtime-room'

export const REALTIME_PATH = '/_atlas/realtime'

export const REALTIME_CLIENT_SCRIPT = `;(function () {
  var endpoint = '${REALTIME_PATH}'
  var maxRoomChars = ${MAX_ROOM_NAME_CHARS}
  var maxMessageBytes = ${MAX_ROOM_MESSAGE_BYTES}
  var pingFrame = ${JSON.stringify(ROOM_PING_FRAME)}
  var pongFrame = ${JSON.stringify(ROOM_PONG_FRAME)}
  var minDelay = 500
  var maxDelay = 10000
  var pingInterval = 20000
  var pingDeadline = 10000
  var wakeDeadline = 3000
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
    var retryTimer = null
    var beatTimer = null
    var deadlineTimer = null
    var attempts = 0
    var closed = false
    var opened = false
    var emit = function (type, value) {
      var list = handlers[type]
      for (var index = 0; index < list.length; index++) list[index](value)
    }
    var clearAll = function () {
      if (retryTimer !== null) { clearTimeout(retryTimer); retryTimer = null }
      if (beatTimer !== null) { clearTimeout(beatTimer); beatTimer = null }
      if (deadlineTimer !== null) { clearTimeout(deadlineTimer); deadlineTimer = null }
    }
    var alive = function () {
      if (deadlineTimer !== null) { clearTimeout(deadlineTimer); deadlineTimer = null }
    }
    var gone = function (next) {
      if (socket !== next) return
      socket = null
      clearAll()
      if (opened) { opened = false; emit('close') }
      if (closed) return
      retryTimer = setTimeout(connect, backoffOf(attempts))
      attempts = attempts + 1
    }
    var deadOf = function (next) {
      if (socket !== next) return
      try { next.close() } catch (error) {}
      gone(next)
    }
    var ping = function (deadline) {
      var next = socket
      if (next === null || next.readyState !== 1) return
      try { next.send(pingFrame) } catch (error) { deadOf(next); return }
      alive()
      deadlineTimer = setTimeout(function () {
        deadlineTimer = null
        deadOf(next)
      }, deadline)
    }
    var beat = function () {
      beatTimer = null
      ping(pingDeadline)
      if (socket === null) return
      beatTimer = setTimeout(beat, pingInterval)
    }
    var connect = function () {
      if (closed) return
      if (retryTimer !== null) { clearTimeout(retryTimer); retryTimer = null }
      var next = new WebSocket(urlOf(room))
      socket = next
      next.onopen = function () {
        if (socket !== next) return
        attempts = 0
        opened = true
        emit('open')
        if (beatTimer !== null) clearTimeout(beatTimer)
        beatTimer = setTimeout(beat, pingInterval)
      }
      next.onmessage = function (event) {
        if (socket !== next) return
        alive()
        if (event.data === pongFrame) return
        var frame = null
        try { frame = JSON.parse(event.data) } catch (error) { return }
        if (!frame || typeof frame !== 'object') return
        if (frame.type === 'message') emit('message', frame.data)
        else if (frame.type === 'peers' && typeof frame.count === 'number') emit('peers', frame.count)
      }
      next.onclose = function () { gone(next) }
      next.onerror = function () {
        try { next.close() } catch (error) {}
      }
    }
    var wake = function () {
      if (closed) return
      if (socket === null) { retryNow(); return }
      ping(wakeDeadline)
    }
    var retryNow = function () {
      if (closed || socket !== null) return
      attempts = 0
      connect()
    }
    var onVisible = function () {
      if (document.visibilityState === 'visible') wake()
    }
    window.addEventListener('online', wake)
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
      clearAll()
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', onVisible)
      var current = socket
      socket = null
      opened = false
      if (current !== null) { try { current.close() } catch (error) {} }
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
