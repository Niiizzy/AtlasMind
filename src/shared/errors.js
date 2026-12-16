/** Creates a stable application error code without exposing internal details. */
export function appError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/** Converts backend failures to a predictable, user-safe resolver response. */
export function resolverError(error) {
  const code = typeof error?.code === 'string' ? error.code : 'INTERNAL';
  const messages = {
    INVALID_INPUT: 'AtlasMind received invalid input. Reload the Jira issue and try again.',
    INVALID_ISSUE_CONTEXT: 'AtlasMind could not identify this Jira issue. Reload the issue and try again.',
    INVALID_BRIEFING_DATA: 'AtlasMind received incomplete issue intelligence. Try again shortly.',
    INVALID_EXECUTIVE_BRIEF: 'AtlasMind could not summarize this issue. Try again shortly.',
    INVALID_EXECUTIVE_NARRATIVE: 'AtlasMind could not describe this issue in plain language. Try again shortly.',
    REPOSITORY_UNAVAILABLE: 'AtlasMind issue intelligence is temporarily unavailable. Try again shortly.',
    INVALID_JIRA_RESPONSE: 'Jira returned incomplete issue details. Try again shortly.',
    NOT_FOUND_OR_HIDDEN: 'This issue was not found or is not visible to you.',
    NOT_AUTHORIZED: 'You do not have permission to view this issue.',
    SOURCE_UNAVAILABLE: 'Jira could not provide issue intelligence right now. Try again shortly.',
    CONFLICT: 'This decision changed since you opened it. Reload and try again.',
  };

  const response = {
    error: {
      code,
      message: messages[code] || 'AtlasMind could not load issue intelligence. Try again shortly.',
    },
  };

  // Phase 2B: the `conflict` sibling is additive and present only for CONFLICT.
  // Only whitelisted, non-sensitive fields are surfaced (no payload echo, no
  // hidden-resource leakage). Existing consumers of `{ error: { code, message } }`
  // keep working unchanged.
  if (code === 'CONFLICT' && error?.conflict && typeof error.conflict === 'object') {
    const { reason, decisionId, expectedVersion, actualVersion, serverStatus, updatedAt, correlationId } = error.conflict;
    response.conflict = {
      reason: typeof reason === 'string' ? reason : null,
      decisionId: typeof decisionId === 'string' ? decisionId : null,
      expectedVersion: Number.isInteger(expectedVersion) ? expectedVersion : null,
      actualVersion: Number.isInteger(actualVersion) ? actualVersion : null,
      serverStatus: typeof serverStatus === 'string' ? serverStatus : null,
      updatedAt: typeof updatedAt === 'string' ? updatedAt : null,
      correlationId: typeof correlationId === 'string' ? correlationId : null,
    };
  }

  return response;
}
