import { appError } from '../../shared/errors.js';

/**
 * Hard bounds for the Executive Narrative. The narrative is deliberately short:
 * it must be readable in under ten seconds, so it stays between two and four
 * sentences and never exceeds 450 characters.
 */
export const EXECUTIVE_NARRATIVE_LIMITS = Object.freeze({
  maxCharacters: 450,
  minimumSentences: 2,
  maximumSentences: 4,
});

/** Counts sentences by their terminal punctuation (. ! ?). */
export function countNarrativeSentences(text) {
  const matches = typeof text === 'string' ? text.match(/[^.!?]+[.!?]+/g) : null;
  return matches ? matches.length : 0;
}

/**
 * The plain-language, executive-level explanation shown immediately beneath the
 * Executive Brief. Like the brief, this model only validates and holds a value;
 * every word is assembled by the `generateExecutiveNarrative` use case so the
 * UI stays presentation-only.
 */
export class ExecutiveNarrative {
  constructor({ text } = {}) {
    if (typeof text !== 'string' || !text.trim() || text.length > EXECUTIVE_NARRATIVE_LIMITS.maxCharacters) {
      throw appError('INVALID_EXECUTIVE_NARRATIVE', 'An executive narrative requires bounded text.');
    }

    const sentenceCount = countNarrativeSentences(text);
    if (sentenceCount < EXECUTIVE_NARRATIVE_LIMITS.minimumSentences ||
      sentenceCount > EXECUTIVE_NARRATIVE_LIMITS.maximumSentences) {
      throw appError('INVALID_EXECUTIVE_NARRATIVE', 'An executive narrative must be between two and four sentences.');
    }

    Object.assign(this, { text, sentenceCount });
  }
}
