import React from 'react';
import { Heading, Inline, Lozenge, Stack, Strong, Text } from '@forge/react';

/** Maps a project health tier to a Forge Lozenge colour. */
const HEALTH_APPEARANCE = {
  'HIGH RISK': 'removed',
  'MEDIUM RISK': 'moved',
  'LOW RISK': 'success',
};

/** Maps a schedule status to a Forge Lozenge colour. */
const SCHEDULE_APPEARANCE = {
  'ON TRACK': 'success',
  'AT RISK': 'removed',
  'NO DUE DATE': 'default',
  UNKNOWN: 'default',
};

/**
 * The five-second Executive Brief shown above every other AtlasMind section.
 * It is presentation-only: all values are computed by the
 * `generateExecutiveBrief` use case, so this component never derives or
 * duplicates intelligence.
 */
export function ExecutiveBriefPanel({ brief }) {
  if (!brief) return null;

  return (
    <Stack space="space.100">
      <Heading size="small">ATLASMIND EXECUTIVE BRIEF</Heading>
      <Stack space="space.050">
        <Inline space="space.100">
          <Text><Strong>Project Health:</Strong></Text>
          <Lozenge appearance={HEALTH_APPEARANCE[brief.projectHealth] ?? 'default'}>
            {brief.projectHealth}
          </Lozenge>
        </Inline>
        <Text><Strong>Dependencies:</Strong> {brief.dependencyCount}</Text>
        <Text><Strong>Historical Decisions:</Strong> {brief.historicalDecisionCount}</Text>
        <Inline space="space.100">
          <Text><Strong>Schedule Status:</Strong></Text>
          <Lozenge appearance={SCHEDULE_APPEARANCE[brief.scheduleStatus] ?? 'default'}>
            {brief.scheduleStatus}
          </Lozenge>
        </Inline>
        <Text><Strong>Recommended Next Action:</Strong> {brief.recommendedNextAction}</Text>
      </Stack>
    </Stack>
  );
}
