import { appError } from '../../shared/errors.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { IssueContext } from '../../domain/models/IssueContext.js';
import { BRIEFING_LIMITS, truncateBriefingText } from '../../shared/briefing-limits.js';

const ISSUE_FIELDS = 'summary,description,status,issuetype,priority,project,duedate,issuelinks';
const MAX_RELATED_WORK = BRIEFING_LIMITS.relatedWork;
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/;
const DUE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DESCRIPTION_CHARACTER_THRESHOLD = 100;
const MAX_DESCRIPTION_NODES = 1000;
const MAX_DESCRIPTION_DEPTH = 16;

/** Jira due dates are calendar dates; anything else is treated as "no due date". */
function normalizedDueDate(value) {
  return typeof value === 'string' && DUE_DATE_PATTERN.test(value) ? value : null;
}

/** Counts only enough Jira description text to evaluate the 100-character rule. */
function descriptionCharacterCount(description) {
  let count = 0;
  let visited = 0;

  function visit(value, depth = 0) {
    if (count >= DESCRIPTION_CHARACTER_THRESHOLD || visited >= MAX_DESCRIPTION_NODES || depth > MAX_DESCRIPTION_DEPTH) return;
    visited += 1;
    if (typeof value === 'string') {
      count = Math.min(DESCRIPTION_CHARACTER_THRESHOLD, count + value.length);
      return;
    }
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length && count < DESCRIPTION_CHARACTER_THRESHOLD && visited < MAX_DESCRIPTION_NODES; index += 1) {
        visit(value[index], depth + 1);
      }
      return;
    }

    if (typeof value.text === 'string') {
      count = Math.min(DESCRIPTION_CHARACTER_THRESHOLD, count + value.text.length);
    }
    if (Array.isArray(value.content)) visit(value.content, depth + 1);
  }

  visit(description);
  return count;
}

function jiraText(value, field, maxCharacters = BRIEFING_LIMITS.textCharacters) {
  if (typeof value !== 'string') {
    throw appError('INVALID_JIRA_RESPONSE', `Jira returned an invalid ${field}.`);
  }
  return truncateBriefingText(value, maxCharacters);
}

function jiraIssueUrl(issue) {
  if (typeof issue.self !== 'string' || issue.self.length > BRIEFING_LIMITS.evidenceUrlCharacters) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue reference.');
  }
  let apiUrl;
  try {
    apiUrl = new URL(issue.self);
  } catch {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue reference.');
  }

  if (apiUrl.protocol !== 'https:' || !apiUrl.pathname.includes('/rest/api/3/issue/')) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue reference.');
  }

  return new URL(`/browse/${encodeURIComponent(issue.key)}`, apiUrl.origin).toString();
}

function validateIssue(issue) {
  const fields = issue?.fields;
  if (
    !issue || typeof issue.id !== 'string' || issue.id.length > BRIEFING_LIMITS.textCharacters ||
    typeof issue.key !== 'string' || !ISSUE_KEY_PATTERN.test(issue.key) ||
    !fields || typeof fields !== 'object' || Array.isArray(fields) ||
    typeof fields.summary !== 'string' || !fields.summary.trim() ||
    typeof fields.project?.key !== 'string' || typeof fields.project?.name !== 'string' ||
    typeof fields.status?.name !== 'string' || typeof fields.issuetype?.name !== 'string' ||
    !Array.isArray(fields.issuelinks)
  ) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an incomplete issue response.');
  }

  return fields;
}

function issueEvidence(issue, relationship, text) {
  const sourceUrl = jiraIssueUrl(issue);
  const summary = text(issue.fields.summary, 'issue summary').value;
  const key = text(issue.key, 'issue key').value;
  const label = text(`${key} - ${summary}`, 'evidence label').value;
  return new EvidenceReference({
    id: `JIRA-${issue.id}`,
    label,
    sourceUrl,
    source: 'jira',
    sourceType: 'Jira issue',
    summary,
    relationship,
  });
}

function relatedIssue(link, direction, text) {
  const issue = link?.[direction];
  if (!issue || typeof issue.id !== 'string' || issue.id.length > BRIEFING_LIMITS.textCharacters ||
    typeof issue.key !== 'string' || !ISSUE_KEY_PATTERN.test(issue.key)) return null;

  const fields = issue.fields;
  if (!fields || typeof fields.summary !== 'string' || typeof fields.status?.name !== 'string') return null;

  const rawRelationship = direction === 'inwardIssue'
    ? (link.type?.inward || 'Related Jira work')
    : (link.type?.outward || 'Related Jira work');
  if (typeof rawRelationship !== 'string') {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue-link relationship.');
  }
  const relationship = text(rawRelationship, 'issue-link relationship').value;
  const summary = text(fields.summary, 'related issue summary').value;
  const status = text(fields.status.name, 'related issue status').value;
  const evidence = issueEvidence(issue, relationship, text);
  return {
    id: text(issue.key, 'related issue key').value,
    title: summary,
    status,
    dueDate: normalizedDueDate(fields.duedate),
    relationship,
    source: 'jira',
    sources: ['jira'],
    summary,
    evidenceReferences: [evidence],
  };
}

function mapJiraError(status) {
  if (status === 404) return appError('NOT_FOUND_OR_HIDDEN', 'The issue was not found or is not visible to you.');
  if (status === 401 || status === 403) return appError('NOT_AUTHORIZED', 'You do not have permission to view this issue.');
  return appError('SOURCE_UNAVAILABLE', 'Jira could not provide issue intelligence right now.');
}

/** Reads one issue in the active Forge user's permission context. */
export class JiraIssueRepository {
  constructor({ requestJira, buildIssuePath } = {}) {
    if (typeof requestJira !== 'function' || typeof buildIssuePath !== 'function') {
      throw new TypeError('JiraIssueRepository requires a Jira request function and a safe path builder.');
    }
    this.requestJira = requestJira;
    this.buildIssuePath = buildIssuePath;
  }

  async getForIssue(issueContext) {
    let response;
    try {
      response = await this.requestJira(this.buildIssuePath(issueContext.issueKey), {
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw appError('SOURCE_UNAVAILABLE', 'Jira could not provide issue intelligence right now.');
    }

    if (!response || response.status !== 200) throw mapJiraError(response?.status);

    let issue;
    try {
      issue = await response.json();
    } catch {
      throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an unreadable issue response.');
    }

    const fields = validateIssue(issue);
    let textWasTruncated = false;
    const text = (value, field, maxCharacters) => {
      const bounded = jiraText(value, field, maxCharacters);
      textWasTruncated ||= bounded.truncated;
      return bounded;
    };
    const currentSummary = text(fields.summary, 'issue summary').value;
    const projectKey = text(fields.project.key, 'project key').value;
    const projectName = text(fields.project.name, 'project name').value;
    const status = text(fields.status.name, 'issue status').value;
    const issueType = text(fields.issuetype.name, 'issue type').value;
    const priority = fields.priority?.name
      ? text(fields.priority.name, 'issue priority').value
      : '';
    const currentEvidence = issueEvidence({ ...issue, fields: { ...fields, summary: currentSummary } }, 'Current issue', text);

    // Inspect a fixed number of Jira links and stop after observing one item
    // beyond the display cap. This avoids creating an unbounded candidates list.
    const linksToInspect = Math.min(fields.issuelinks.length, BRIEFING_LIMITS.jiraIssueLinksToInspect);
    const relatedWork = [];
    let relatedWorkLimitReached = false;
    for (let index = 0; index < linksToInspect && !relatedWorkLimitReached; index += 1) {
      const link = fields.issuelinks[index];
      for (const direction of ['inwardIssue', 'outwardIssue']) {
        const related = relatedIssue(link, direction, text);
        if (!related) continue;
        if (relatedWork.length === MAX_RELATED_WORK) {
          relatedWorkLimitReached = true;
          break;
        }
        relatedWork.push(related);
      }
    }
    const traversalLimitReached = fields.issuelinks.length >= BRIEFING_LIMITS.jiraIssueLinksToInspect;
    const isPartial = relatedWorkLimitReached || traversalLimitReached || textWasTruncated;

    return {
      issueContext: new IssueContext({
        issueKey: text(issue.key, 'issue key').value,
        issueId: issue.id,
        projectKey,
        projectName,
        summary: currentSummary,
        status,
        issueType,
        priority,
        dueDate: normalizedDueDate(fields.duedate),
      }),
      relatedWork,
      relatedWorkCount: relatedWork.length + (relatedWorkLimitReached ? 1 : 0),
      descriptionCharacterCount: descriptionCharacterCount(fields.description),
      evidence: [currentEvidence, ...relatedWork.map((item) => item.evidenceReferences[0])],
      coverage: {
        source: 'Jira',
        isPartial,
        relatedWorkLimit: MAX_RELATED_WORK,
        issueLinkTraversalLimit: BRIEFING_LIMITS.jiraIssueLinksToInspect,
      },
    };
  }
}

export { ISSUE_FIELDS, MAX_RELATED_WORK };
