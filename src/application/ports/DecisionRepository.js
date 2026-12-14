/**
 * Application boundary for Decision Ledger persistence.
 * Implementations must partition records by trusted installation/site context.
 */
export class DecisionRepository {
  async create(_record, _context) {
    throw new Error('DecisionRepository.create must be implemented by an adapter.');
  }

  async getById(_id, _context) {
    throw new Error('DecisionRepository.getById must be implemented by an adapter.');
  }

  /**
   * Phase 2B: the single canonical, atomic decision mutation path.
   *
   * Both capture and update flow through this method so the optimistic-concurrency
   * (CAS on `version`) and idempotency (replay / payload-mismatch) envelopes can
   * never diverge. The adapter commits one all-or-nothing Forge transaction:
   * a precondition check plus the record write plus the idempotency marker.
   */
  async commitMutation(_mutation) {
    throw new Error('DecisionRepository.commitMutation must be implemented by an adapter.');
  }

  /**
   * Phase 2B: reads the (unexpired) idempotency record for a scope tuple.
   * Backs the replay fast-path and payload-mismatch detection.
   */
  async findIdempotencyRecord(_siteId, _operation, _actorAccountId, _keyHash, _options = {}) {
    throw new Error('DecisionRepository.findIdempotencyRecord must be implemented by an adapter.');
  }
}
