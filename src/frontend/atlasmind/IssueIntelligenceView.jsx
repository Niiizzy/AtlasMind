import React from 'react';
import { Button, Heading, Label, Lozenge, SectionMessage, Spinner, Stack, Strong, Text, TextArea, Textfield } from '@forge/react';
import { useState } from 'react';
import { BriefingSection } from './BriefingSection.jsx';
import { ExecutiveBriefPanel } from './ExecutiveBriefPanel.jsx';
import { ExecutiveNarrativePanel } from './ExecutiveNarrativePanel.jsx';
import { useIssueIntelligence } from './use-issue-intelligence.js';

const SECTION_EMPTY_MESSAGES = {
  relatedWork: 'No linked Jira or Teamwork Graph work was found for this issue.',
  historicalDecisions: 'No accepted, rejected, or superseded decisions are associated with this issue or project.',
  risks: 'No deterministic risk signals were identified from the available Jira issue, relationship, and decision context.',
  evidence: 'No Jira evidence references were returned.',
};

export function IssueIntelligenceView({ compact = false }) {
  const { issueKey, briefing, error, loading, refresh, captureDecision } = useIssueIntelligence();
  const [decisionTitle, setDecisionTitle] = useState('');
  const [decisionStatement, setDecisionStatement] = useState('');
  const [reviewingDecision, setReviewingDecision] = useState(false);
  const [savingDecision, setSavingDecision] = useState(false);
  const [captureError, setCaptureError] = useState(null);
  const [captureSuccess, setCaptureSuccess] = useState(null);
  const [captureIdempotencyKey, setCaptureIdempotencyKey] = useState(null);

  const reviewDecision = () => {
    setCaptureError(null);
    setCaptureSuccess(null);
    setCaptureIdempotencyKey(globalThis.crypto.randomUUID());
    setReviewingDecision(true);
  };

  const confirmDecision = async () => {
    setSavingDecision(true);
    setCaptureError(null);
    try {
      const result = await captureDecision({
        title: decisionTitle,
        statement: decisionStatement,
        idempotencyKey: captureIdempotencyKey,
      });
      setCaptureSuccess(result);
      setDecisionTitle('');
      setDecisionStatement('');
      setReviewingDecision(false);
      setCaptureIdempotencyKey(null);
    } catch (captureFailure) {
      setCaptureError(captureFailure.message || 'AtlasMind could not save this decision. Try again.');
    } finally {
      setSavingDecision(false);
    }
  };

  const cancelDecisionReview = () => {
    setReviewingDecision(false);
    setCaptureIdempotencyKey(null);
    setCaptureError(null);
  };

  if (loading && !briefing) {
    return (
      <Stack space="space.150">
        <Spinner />
        <Text>Loading AtlasMind issue intelligence...</Text>
      </Stack>
    );
  }

  if (error && !briefing) {
    return (
      <Stack space="space.150">
        <SectionMessage appearance="error" title="Issue intelligence unavailable">
          <Text>{error}</Text>
        </SectionMessage>
        <Button appearance="default" onClick={refresh}>Try again</Button>
      </Stack>
    );
  }

  if (!briefing) return <Text>AtlasMind has no issue intelligence to display.</Text>;

  return (
    <Stack space="space.200">
      <ExecutiveBriefPanel brief={briefing.executiveBrief} />
      <ExecutiveNarrativePanel narrative={briefing.executiveNarrative} />

      <Stack space="space.050">
        <Heading size="medium">AtlasMind</Heading>
        <Text>Organizational intelligence for {issueKey || briefing.issueContext.issueKey}</Text>
        <Text>{briefing.projectName}</Text>
        <Text>Coverage: current Jira issue, Jira links, and Teamwork Graph relationships.</Text>
        <Text>{briefing.issueContext.issueType} · {briefing.issueContext.status}{briefing.issueContext.priority ? ` · ${briefing.issueContext.priority}` : ''}{briefing.issueContext.dueDate ? ` · Due ${briefing.issueContext.dueDate}` : ' · No due date'}</Text>
        <Text>{briefing.issueContext.summary}</Text>
      </Stack>

      {briefing.coverage?.isPartial && (
        <SectionMessage appearance="information" title="Partial briefing coverage">
          <Text>One or more search limits or source checks were incomplete; displayed results may not include all related information.</Text>
        </SectionMessage>
      )}
      {briefing.coverage?.teamworkGraph?.state === 'unavailable' && (
        <SectionMessage appearance="warning" title="Teamwork Graph unavailable">
          <Text>Graph relationships could not be retrieved. Jira issue intelligence remains available.</Text>
        </SectionMessage>
      )}
      {briefing.coverage?.teamworkGraph?.state === 'empty-or-unreadable' && (
        <SectionMessage appearance="information" title="No Teamwork Graph relationships returned">
          <Text>No relationships were returned. An empty result can also mean the organization administrator has not granted the required Teamwork Graph scope.</Text>
        </SectionMessage>
      )}

      {compact ? (
        <Stack space="space.050">
          <Heading size="small">Brief Summary</Heading>
          <Text>{briefing.relatedWork.length} linked Jira work items are visible from this issue.</Text>
        </Stack>
      ) : (
        <>
          <BriefingSection
            title="Related Work"
            items={briefing.relatedWork}
            emptyMessage={SECTION_EMPTY_MESSAGES.relatedWork}
          />
          <BriefingSection
            title="Historical Decisions"
            items={briefing.historicalDecisions}
            emptyMessage={SECTION_EMPTY_MESSAGES.historicalDecisions}
          />
          {!compact && (
            <Stack space="space.100">
              <Heading size="small">Capture a Decision</Heading>
              <Text>Record a confirmed decision as accepted and link it to this Jira issue.</Text>
              {!reviewingDecision ? (
                <>
                  <Label labelFor="decision-title">Decision title</Label>
                  <Textfield
                    id="decision-title"
                    name="decision-title"
                    value={decisionTitle}
                    maxLength={300}
                    isRequired
                    onChange={(event) => setDecisionTitle(event.target.value)}
                  />
                  <Label labelFor="decision-statement">Decision</Label>
                  <TextArea
                    id="decision-statement"
                    name="decision-statement"
                    value={decisionStatement}
                    maxLength={4000}
                    minimumRows={3}
                    isRequired
                    onChange={(event) => setDecisionStatement(event.target.value)}
                  />
                  <Button
                    appearance="primary"
                    isDisabled={!decisionTitle.trim() || !decisionStatement.trim() || savingDecision}
                    onClick={reviewDecision}
                  >Review decision</Button>
                </>
              ) : (
                <SectionMessage appearance="information" title="Confirm this accepted decision">
                  <Stack space="space.100">
                    <Text><Strong>Title:</Strong> {decisionTitle}</Text>
                    <Text><Strong>Decision:</Strong> {decisionStatement}</Text>
                    <Text>This will be associated with {briefing.issueContext.issueKey} and include a verified Jira issue reference.</Text>
                    <Stack space="space.100">
                      <Button appearance="primary" isDisabled={savingDecision} onClick={confirmDecision}>
                        {savingDecision ? 'Saving decision…' : 'Confirm and save accepted decision'}
                      </Button>
                      <Button appearance="default" isDisabled={savingDecision} onClick={cancelDecisionReview}>Edit decision</Button>
                    </Stack>
                  </Stack>
                </SectionMessage>
              )}
              {captureError && <SectionMessage appearance="error" title="Decision was not saved"><Text>{captureError}</Text></SectionMessage>}
              {captureSuccess && (
                <SectionMessage appearance="success" title="Decision saved">
                  <Text>Accepted decision saved. The issue briefing is refreshing; it will appear in Historical Decisions once the search index reflects the association.</Text>
                </SectionMessage>
              )}
            </Stack>
          )}
          {briefing.coverage?.historicalDecisions?.isPartial && (
            <SectionMessage appearance="information" title="Historical Decisions are partial">
              <Text>Some related decisions or their Jira evidence could not be verified or retrieved.</Text>
            </SectionMessage>
          )}
        </>
      )}
      <BriefingSection
        title={compact ? 'Risk Summary' : 'Risks'}
        items={briefing.risks}
        emptyMessage={SECTION_EMPTY_MESSAGES.risks}
        compact={compact}
      />

      {compact ? (
        <Stack space="space.050">
          <Heading size="small">Recommended Action</Heading>
          {briefing.recommendations[0] ? (
            <>
              <Text>{briefing.recommendations[0].title}</Text>
              <Text>{briefing.recommendations[0].rationale}</Text>
            </>
          ) : <Text>No next action is recommended from the available Jira context.</Text>}
        </Stack>
      ) : (
        <BriefingSection
          title="Recommendations"
          items={briefing.recommendations}
          emptyMessage="No next action is recommended from the available Jira context."
        />
      )}

      {!compact && (
        <BriefingSection
          title="Evidence"
          items={briefing.evidence}
          emptyMessage={SECTION_EMPTY_MESSAGES.evidence}
        />
      )}

      <Stack space="space.100">
        <Text>Updated {new Date(briefing.generatedAt).toLocaleString()}</Text>
        {loading && <Lozenge appearance="default">Refreshing</Lozenge>}
        {!compact && <Button appearance="default" onClick={refresh}>Refresh</Button>}
      </Stack>
      {error && (
        <SectionMessage appearance="warning" title="Refresh did not complete">
          <Text>{error}. The last successfully loaded Jira briefing is still shown.</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}
