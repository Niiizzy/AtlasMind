/** Storage boundary for the indexed Jira relationships attached to decisions. */
export class DecisionAssociationRepository {
  async findForDecision(_siteId, _decisionId) {
    throw new Error('DecisionAssociationRepository.findForDecision must be implemented by an adapter.');
  }

  async search(_query) {
    throw new Error('DecisionAssociationRepository.search must be implemented by an adapter.');
  }
}
