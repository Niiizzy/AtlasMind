import React from 'react';
import { Heading, Stack, Text } from '@forge/react';

/** Shown when no narrative could be generated, so the issue view still renders. */
const NARRATIVE_FALLBACK = 'No executive narrative available.';

/**
 * The plain-language Executive Narrative shown directly beneath the Executive
 * Brief. It is presentation-only: the text is produced by whichever narrative
 * provider succeeds (the Forge LLM provider, or the deterministic fallback),
 * and both yield the same `ExecutiveNarrative` shape. When no narrative is
 * available the panel shows a neutral fallback so a generation failure never
 * breaks the issue view.
 */
export function ExecutiveNarrativePanel({ narrative }) {
  const text = typeof narrative?.text === 'string' && narrative.text.trim()
    ? narrative.text
    : NARRATIVE_FALLBACK;

  return (
    <Stack space="space.050">
      <Heading size="small">Executive Narrative</Heading>
      <Text>{text}</Text>
    </Stack>
  );
}
