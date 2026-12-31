const TEST_SERVICE_URL = /^ATLAS_TEST_(DATABASE|REDIS)_URL$/
const LOOPBACK_PORT = /^(\w+:\/\/(?:[^/?#]*@)?(?:127\.0\.0\.1|localhost)):\d+(?=[/?#]|$)/

/**
 * The value a fingerprint covers. Docker binds CI's test services to a free port of the runner, so
 * the port in their URL differs between runs that use the same service.
 */
export function inputValueOf(params: { name: string; value: string }) {
  const { name, value } = params
  return TEST_SERVICE_URL.test(name) ? value.replace(LOOPBACK_PORT, '$1') : value
}
