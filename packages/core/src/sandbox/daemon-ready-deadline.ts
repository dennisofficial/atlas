// https://www.agent37.com/docs/agents-api/instances/start — an instance that answers `running` still
// boots its daemon, so the first link readiness after a wake is the daemon's own deadline rather
// than the one a call waits on.
export const DAEMON_READY_DEADLINE_MS = 2 * 60_000
