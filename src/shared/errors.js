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
    REPOSITORY_UNAVAILABLE: 'AtlasMind issue intelligence is temporarily unavailable. Try again shortly.',
    INVALID_JIRA_RESPONSE: 'Jira returned incomplete issue details. Try again shortly.',
    NOT_FOUND_OR_HIDDEN: 'This issue was not found or is not visible to you.',
    NOT_AUTHORIZED: 'You do not have permission to view this issue.',
    SOURCE_UNAVAILABLE: 'Jira could not provide issue intelligence right now. Try again shortly.',
  };

  return {
    error: {
      code,
      message: messages[code] || 'AtlasMind could not load issue intelligence. Try again shortly.',
    },
  };
}
