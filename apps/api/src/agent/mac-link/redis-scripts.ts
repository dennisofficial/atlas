const WRITE_OWNER = `
redis.call('set', KEYS[2], cjson.encode({ instanceId = ARGV[1], connectedAt = tonumber(ARGV[3]), epoch = epoch }), 'EX', ARGV[4])
redis.call('sadd', KEYS[3], ARGV[2])
redis.call('expire', KEYS[3], ARGV[6])
redis.call('set', KEYS[4], ARGV[2], 'EX', ARGV[5])
redis.call('set', KEYS[5], ARGV[2], 'EX', ARGV[5])
local presence = cjson.encode({ instanceId = ARGV[1], deviceId = ARGV[2], epoch = epoch })
`

export const CLAIM_DEVICE_SCRIPT = `
local epoch = redis.call('incr', KEYS[1])
redis.call('expire', KEYS[1], ARGV[6])
${WRITE_OWNER}
redis.call('set', KEYS[6], presence, 'EX', ARGV[4])
return epoch
`

export const RENEW_DEVICE_SCRIPT = `
local epoch = tonumber(ARGV[7])
if tonumber(redis.call('get', KEYS[1]) or '0') > epoch then return 0 end
redis.call('set', KEYS[1], ARGV[7], 'EX', ARGV[6])
${WRITE_OWNER}
local ok, named = pcall(cjson.decode, redis.call('get', KEYS[6]) or '')
if not ok or type(named) ~= 'table' or named.deviceId == ARGV[2] then
  redis.call('set', KEYS[6], presence, 'EX', ARGV[4])
end
return 1
`

export const RELEASE_DEVICE_SCRIPT = `
local function owned(key)
  local ok, value = pcall(cjson.decode, redis.call('get', key) or '')
  if ok and type(value) == 'table' and value.instanceId == ARGV[1] and value.epoch == tonumber(ARGV[3]) then
    return value
  end
end
if owned(KEYS[1]) then redis.call('del', KEYS[1]) end
local named = owned(KEYS[2])
if named and named.deviceId == ARGV[2] then redis.call('del', KEYS[2]) end
return 1
`

export const SWAP_AFFINITY_SCRIPT = `
if (redis.call('get', KEYS[1]) or '') ~= ARGV[1] then return 0 end
redis.call('set', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1
`
