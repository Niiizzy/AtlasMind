/**
 * Application port for Executive Narrative generation.
 *
 * A provider turns the briefing outputs AtlasMind already computed into a
 * validated `ExecutiveNarrative`. Adapters (for example a Forge LLM provider)
 * implement `generate`; the narrative resolver tries them in order and always
 * keeps the deterministic generator as its final fallback.
 */
export class ExecutiveNarrativeProvider {
  /** Human-readable provider name, surfaced in diagnostics. */
  get name() {
    return this.constructor.name;
  }

  /**
   * @param {object} _request The narrative inputs (issue context, executive
   *   brief, risks, related work, historical decisions, recommendations).
   * @returns {Promise<import('../../domain/models/ExecutiveNarrative.js').ExecutiveNarrative>}
   */
  async generate(_request) {
    throw new Error('ExecutiveNarrativeProvider.generate must be implemented by an adapter.');
  }
}
