import { DecisionRecord } from '../../domain/models/DecisionRecord.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { SEEDED_ORGANIZATIONAL_DATA } from './seeded-organizational-data.js';

export class MockDecisionRepository {
  async findForIssue() {
    return SEEDED_ORGANIZATIONAL_DATA.decisions.map((record) => new DecisionRecord({
      ...structuredClone(record),
      evidenceReferences: record.evidenceReferences.map((item) => new EvidenceReference(item)),
    }));
  }
}
