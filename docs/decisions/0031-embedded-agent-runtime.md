# 0031. Share the agent loop, not the control plane

Accepted 2026-12-16.

An SDK caller can restart a worker without starting Atlas Cloud. Conversation storage alone cannot establish who may dispatch a tool or whether an input was already consumed.

The embedded SDK and Cloud use the same agent record, intake, turn entry, recovery policy and `LoopTurnRunner`. The event log remains the source of loop state. An embedded SQL runtime owns a durable inbox and a renewable, fenced thread lease. It commits inbox consumption with the corresponding log rows. Its caller provides the worker and decides when to call `resume()`.

Cloud retains its session leases, wake path, control-plane schema and pod daemon. Only a runtime with evidence that a command is still running can reattach to it. An embedded worker without that evidence records an interrupted result for an unresolved dispatched write rather than blindly repeating it.

This does not decide D2 (the local control plane). An embedded SQLite file is not a local Atlas session or a replica of a Cloud session. Vercel AI SDK adapters translate inputs and results; the adapter does not run a second tool loop.
