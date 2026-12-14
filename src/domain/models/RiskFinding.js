import { appError } from '../../shared/errors.js';

const ALLOWED_SEVERITIES = new Set(['low', 'medium', 'high']);

export class RiskFinding {
  constructor({ id, title, severity = 'medium', rationale, status = 'open', evidenceReferences = [] } = {}) {
    if (!id || !title || !rationale || !ALLOWED_SEVERITIES.has(severity)) {
      throw appError('INVALID_RISK_FINDING', 'A risk finding requires an ID, title, rationale, and supported severity.');
    }
    if (!Array.isArray(evidenceReferences)) {
      throw appError('INVALID_RISK_FINDING', 'Risk evidence must be a list.');
    }

    Object.assign(this, { id, title, severity, rationale, status, evidenceReferences });
  }
}
