import { useCallback, useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';

function createIdempotencyKey() {
  return globalThis.crypto.randomUUID();
}

/**
 * Loads the issue identity from the Forge host and asks the backend for the
 * briefing. The issue key is deliberately not sent by the browser as input.
 */
export function useIssueIntelligence() {
  const [issueKey, setIssueKey] = useState(null);
  const [briefing, setBriefing] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    let isActive = true;

    view.getContext()
      .then((context) => {
        const currentIssueKey = context?.extension?.issue?.key;
        if (isActive) {
          setIssueKey(currentIssueKey || null);
          if (!currentIssueKey) {
            setError('AtlasMind could not identify this Jira issue.');
            setLoading(false);
          }
        }
      })
      .catch(() => {
        if (isActive) {
          setError('AtlasMind could not read the current Jira issue context.');
          setLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    if (!issueKey) return undefined;

    let isActive = true;
    setLoading(true);
    setError(null);

    invoke('getIssueBriefing')
      .then((response) => {
        if (!isActive) return;
        if (response?.error) {
          setError(response.error.message || 'AtlasMind could not load issue intelligence.');
          return;
        }
        setBriefing(response);
      })
      .catch(() => {
        if (isActive) {
          setError('AtlasMind could not load issue intelligence. Try again shortly.');
        }
      })
      .finally(() => {
        if (isActive) setLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [issueKey, refreshVersion]);

  const refresh = useCallback(() => {
    setRefreshVersion((version) => version + 1);
  }, []);

  const captureDecision = useCallback(async ({ title, statement, idempotencyKey }) => {
    const response = await invoke('captureDecision', {
      title,
      statement,
      confirmed: true,
      idempotencyKey: idempotencyKey || createIdempotencyKey(),
    });
    if (response?.error) {
      const captureError = new Error(response.error.message || 'AtlasMind could not save this decision.');
      captureError.code = response.error.code;
      throw captureError;
    }
    if (!response?.decisionId || response.status !== 'accepted') {
      throw new Error('AtlasMind could not confirm that the decision was saved.');
    }

    // The saved decision is read back through the regular issue briefing path.
    setRefreshVersion((version) => version + 1);
    return response;
  }, []);

  return { issueKey, briefing, error, loading, refresh, captureDecision };
}
