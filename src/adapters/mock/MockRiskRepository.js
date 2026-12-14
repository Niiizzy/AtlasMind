import { RiskFinding } from '../../domain/models/RiskFinding.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { SEEDED_ORGANIZATIONAL_DATA } from './seeded-organizational-data.js';

export class MockRiskRepository {
  async findForIssue() {
    return SEEDED_ORGANIZATIONAL_DATA.risks.map((risk) => new RiskFinding({
      ...structuredClone(risk),
      evidenceReferences: risk.evidenceReferences.map((item) => new EvidenceReference(item)),
    }));
  }
}
