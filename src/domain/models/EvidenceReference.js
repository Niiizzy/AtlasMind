import { appError } from '../../shared/errors.js';

export class EvidenceReference {
  constructor({ id, label, sourceUrl, source = 'jira', sourceType = 'Atlassian', summary = '', relationship = '' } = {}) {
    let parsedUrl;
    try {
      parsedUrl = new URL(sourceUrl);
    } catch {
      throw appError('INVALID_EVIDENCE_REFERENCE', 'Evidence requires a valid web URL.');
    }

    if (!['https:', 'http:'].includes(parsedUrl.protocol)) {
      throw appError('INVALID_EVIDENCE_REFERENCE', 'Evidence URLs must use HTTP or HTTPS.');
    }
    if (!id || !label) {
      throw appError('INVALID_EVIDENCE_REFERENCE', 'Evidence requires an ID and label.');
    }
    if (!['jira', 'teamwork-graph'].includes(source)) {
      throw appError('INVALID_EVIDENCE_REFERENCE', 'Evidence source provenance is invalid.');
    }

    Object.assign(this, { id, label, sourceUrl: parsedUrl.toString(), source, sourceType, summary, relationship });
  }
}
