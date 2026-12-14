/**
 * Minimal structured logging for Forge functions.
 *
 * Forge captures `console` output in `forge logs` and in the `forge tunnel`
 * terminal, so one JSON line per event is the most reliable way to surface what
 * a resolver actually did. Callers must only pass non-sensitive identifiers —
 * never decision statements, evidence text, or raw idempotency keys.
 */
export function logEvent(event, fields = {}) {
  try {
    console.log(JSON.stringify({ source: 'atlasmind', event, ...fields }));
  } catch {
    // Logging must never mask the failure it is trying to describe.
    console.log(`atlasmind ${event}`);
  }
}

/**
 * Writes the diagnostic details for a caught exception to Forge's error stream.
 * Keep error fields explicit so Error objects, circular metadata, or storage
 * payloads cannot accidentally be serialized into application logs.
 */
export function logFailure(event, fields = {}, error) {
  const details = {
    errorName: typeof error?.name === 'string' ? error.name : null,
    errorCode: typeof error?.code === 'string' ? error.code : null,
    errorMessage: error?.message === undefined ? String(error) : String(error.message),
    stack: typeof error?.stack === 'string' ? error.stack : null,
  };

  try {
    console.error(JSON.stringify({ source: 'atlasmind', event, ...fields, ...details }));
  } catch {
    // A diagnostic failure must never replace the application failure.
    console.error(`atlasmind ${event}: ${details.errorName ?? 'Error'}: ${details.errorMessage}`);
  }
}
