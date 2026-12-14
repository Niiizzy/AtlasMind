const approvalEvidence = {
  id: 'EVIDENCE-IAM-52',
  label: 'IAM-52 - Identity provider approval checklist',
  sourceUrl: 'https://example.atlassian.net/browse/IAM-52',
  sourceType: 'Jira issue',
  summary: 'Security review and IAM approval are required before the production rollout.',
  relationship: 'Approval dependency',
};

const decisionEvidence = {
  id: 'EVIDENCE-ADR-14',
  label: 'ADR-14 - Authentication Standard',
  sourceUrl: 'https://example.atlassian.net/wiki/spaces/IDENT/pages/adr-14',
  sourceType: 'Confluence decision record',
  summary: 'The organization selected centralized authentication for new identity flows.',
  relationship: 'Historical decision',
};

export const SEEDED_ORGANIZATIONAL_DATA = Object.freeze({
  projectName: 'Identity Modernization',
  relatedWork: [
    {
      id: 'IDENT-118',
      title: 'Migrate account recovery to the central identity provider',
      status: 'Done',
      relationship: 'Related implementation',
      summary: 'Completed the first recovery flow using the centralized authentication service.',
      evidenceReferences: [decisionEvidence],
    },
    {
      id: 'IAM-52',
      title: 'Complete IAM approval checklist for production rollout',
      status: 'In Progress',
      relationship: 'Potential dependency',
      summary: 'Security review and IAM approval remain open for the rollout.',
      evidenceReferences: [approvalEvidence],
    },
  ],
  decisions: [
    {
      id: 'ADR-14',
      title: 'Authentication Standard',
      decision: 'Use centralized authentication for new identity flows.',
      status: 'accepted',
      projectName: 'Identity Modernization',
      decidedAt: '2025-10-14',
      rationale: 'A shared identity provider reduces duplicated authentication logic and standardizes security controls.',
      evidenceReferences: [decisionEvidence],
    },
  ],
  risks: [
    {
      id: 'RISK-IAM-APPROVAL',
      title: 'IAM approvals may delay launch',
      severity: 'high',
      rationale: 'The production approval checklist is still in progress and is a prerequisite for rollout.',
      status: 'open',
      evidenceReferences: [approvalEvidence],
    },
  ],
});
