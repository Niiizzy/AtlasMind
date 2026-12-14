# AtlasMind Implementation Plan

**Document type:** Sequential build roadmap  
**Status:** Proposed  
**Date:** 12 December 2026  
**Product:** AtlasMind — An Organizational Memory and Risk Prevention Platform powered by Teamwork Graph

## Purpose

This plan translates the [Engineering Design Document](ENGINEERING-DESIGN-DOCUMENT.md) and [Reconciled Architecture Addendum](RECONCILED-ARCHITECTURE-ADDENDUM.md) into sequenced implementation phases. It is intended to be actionable by a coding agent one phase at a time.

The architecture remains a Forge-first modular monolith. UI, Rovo actions, and MCP tools call shared application use cases; Teamwork Graph, Jira, Forge storage, and agent-facing entry points remain adapters. Each phase must preserve permission-aware reads, evidence provenance, bounded inputs/outputs, tenant isolation, and graceful degradation.

### Planning conventions

- Paths are relative to the repository root `C:\Projects\AtlasMind`.
- “Create” and “modify” lists are planned target files. The implementing agent must inspect the current repository and manifest before editing; adapt to the live tree without replacing unrelated work.
- A file listed in a later phase should be created only when that phase begins, unless an earlier phase needs a stable interface. Keep interfaces small and document any intentional deviation.
- Keep vanilla, idiomatic JavaScript. Forge UI must use `@forge/react` UI Kit components only; do not add `@forge/ui` or third-party React components.
- Do not add scopes until the feature needs them. Every manifest permission change must be validated with `forge lint`; any new scope/egress control follows the required redeploy-then-reinstall lifecycle when deployment is authorized.
- Testing requirements below are planned acceptance work. They are not a request to run tests while producing this plan.
- Do not deploy, install, publish, or make external Marketplace changes as part of these phases without separate authorization.

## Phase dependency map

```mermaid
flowchart LR
  P1[1. Issue Intelligence MVP] --> P2[2. Decision Memory Layer]
  P1 --> P3[3. Teamwork Graph Integration]
  P2 --> P3
  P3 --> P4[4. Rovo Agent]
  P4 --> P5[5. MCP Server]
  P1 --> P6[6. Marketplace Hardening]
  P2 --> P6
  P3 --> P6
  P4 --> P6
  P5 --> P6
```

Phases 2 and 3 can be worked in parallel after Phase 1 interfaces stabilize, but should be integrated in the listed order. Phases 4 and 5 must reuse stable shared use cases from earlier phases. Phase 6 begins with continuous hardening but reaches its final Definition of Done after feature/API surfaces are stable.

## Cross-phase engineering rules

1. Read the current `manifest.yml`, `AGENTS.md`, `package.json`, and `src/` before each phase; preserve intentional local edits.
2. Keep resolver/action functions thin: validate input, derive caller/site from Forge context, invoke a use case, normalize errors.
3. Do not trust client-supplied site IDs, user IDs, project IDs, or authorization claims. Verify issue context against the Forge invocation/view context.
4. Treat source text as untrusted. Any synthesis must cite fetched sources, distinguish observation from inference, and include freshness/coverage caveats.
5. Use `asUser()` or current-user bridge APIs for user-visible product reads. Never fall back to app credentials to reveal data unavailable to the user.
6. Source references and cached snapshots do not grant access. Reauthorize and refresh source data before showing it.
7. Do not log request payloads, source content, prompts, or generated content. Use minimal structured logs and correlation IDs.
8. No unsolicited issue comments, assignments, or field updates in the MVP. All writes require explicit user intent, authorization, idempotency, and a clear result.
9. Maintain Jira-only behavior when Teamwork Graph is unavailable or not configured. Be explicit about partial coverage.
10. Use Forge-supported UI Kit components only and follow the root project instructions for Forge CLI location, lint, and scope lifecycle.

---

## Phase 1 — Issue Intelligence MVP

### Objective

Replace the generated Hello World experience with a useful, permission-aware Jira issue briefing. Establish the shared domain/application structure and the user-facing contract that later Decision Ledger, Teamwork Graph, Rovo, and MCP work will extend.

The first vertical slice should display current issue facts, bounded Jira-only related-work signals where a supported Jira API can provide them, source links, freshness, and helpful empty/partial/error states. No broad Teamwork Graph, autonomous writing, or risk scoring is required in this phase.

### Deliverables

- Jira issue panel branded and worded for AtlasMind with summary, relevant context, sources, refresh, loading, empty, partial, and error states.
- A view-context adapter that derives the current issue identity from Forge context.
- Shared `buildIssueBriefing` use case and typed response shape.
- Jira adapter that reads only necessary fields in the current user’s context.
- Stable, user-safe error codes and bounded response sizes.
- An initial local test/verification structure and a manifest validation checklist.
- Generated background-script random-number behavior removed from the product path. Retain/remove the module only after verifying its actual generated registration and whether Phase 1 has a documented need; default is remove.
- Existing issue context module either hidden/removed from the product path or repurposed as a concise entry point based on the implemented UX decision. The issue panel remains primary.

### Forge modules affected

- `jira:issuePanel`: primary AtlasMind experience; update title, description, icon/resource, and resolver binding as needed.
- `jira:issueContext`: optional compact entry point; remove if redundant after UX decision.
- `function`: consolidate or add resolver function definitions for issue briefing.
- `resources`: define clear UI entry points and paths.
- `app.runtime`: retain existing Node.js 24 runtime unless Forge compatibility evidence requires a change.
- `permissions.scopes`: add the minimum Jira read scope only after confirming the chosen endpoint/API requirement.

### Files to create

```text
src/application/use-cases/build-issue-briefing.js
src/application/policies/authorization.js
src/domain/context/issue-context.js
src/domain/context/context-briefing.js
src/adapters/jira/issue-reader.js
src/shared/errors/app-error.js
src/shared/validation/issue-briefing-input.js
src/shared/limits.js
src/resolvers/issue-intelligence.js
src/frontend/issue-panel/index.jsx
src/frontend/issue-panel/components/BriefingView.jsx
src/frontend/issue-panel/components/BriefingState.jsx
src/frontend/issue-panel/view-models/briefing-view-model.js
```

Add tests and fixtures under the project’s chosen test layout when establishing the test tooling. Do not assume the generated project already has a test runner.

### Files to modify

```text
manifest.yml
package.json                         # only if scripts or a justified dependency are needed
src/jira-issue-panel.js              # replace or redirect generated export
src/jira-issue-context.js            # if retaining/rebinding issue context module
src/resolvers/jira-issue-panel.js    # remove placeholder or delegate to shared resolver
src/resolvers/jira-issue-context.js  # remove placeholder or delegate to shared resolver
src/frontend/main-ui-kit/jira-issue-panel.jsx
src/frontend/main-ui-kit/jira-issue-context.jsx
src/frontend/main-ui-kit/jira-issue-view-background-script.jsx
src/frontend/main-ui-kit/jira-issue-view-background-script-bs/index.jsx
src/frontend/main-ui-kit/jira-issue-view-background-script-ip/index.jsx
```

Remove obsolete generated files only after their manifest references have been removed and the replacement path is verified. Do not delete the entire generated structure blindly.

### Teamwork Graph dependencies

- None for the Phase 1 baseline.
- Define an adapter boundary or provider contract so Phase 3 can add Graph results without redesigning the UI/use case.
- The briefing must identify that its initial coverage is Jira-only; do not imply organization-wide discovery.

### Rovo dependencies

- None. Do not add Rovo modules or agent-specific logic in this phase.
- Stabilize the `buildIssueBriefing` application contract so Rovo can invoke it later.

### MCP dependencies

- None. Do not add MCP modules or expose arbitrary resolver functions.
- Keep response models serialization-safe for future actions.

### Testing requirements

- Unit tests for issue-context normalization, input validation, error mapping, and briefing response construction.
- Adapter tests for successful Jira response, missing/hidden issue, permission failure, malformed response, and API unavailability.
- UI-level verification for loading, no results, partial results, retry/refresh, and long content behavior using UI Kit-compatible patterns.
- Authorization tests proving client-supplied site/user values are ignored and the platform context controls tenant and issue identity.
- Manual verification in a Jira development site for correct issue binding and opening source links.
- Run `forge lint` after manifest changes and review required scopes against actual calls.

### Definition of Done

- The generated “Hello World” and random event demo are no longer visible in the user experience.
- Opening a Jira issue shows a useful, correctly scoped briefing or an honest empty/partial state.
- Every displayed source is attributable and opens the source object.
- Unauthorized or unavailable data is omitted safely; no app-context fallback exposes it.
- UI, resolver, application, domain, and Jira adapter responsibilities are separated.
- Manifest validates; Phase 1 acceptance checks pass; no unsolicited writes occur.

---

## Phase 2 — Decision Memory Layer

### Objective

Add AtlasMind’s durable, user-confirmed organizational memory: a versioned Decision Ledger linked to Jira issues and source evidence. Make decisions discoverable from the issue briefing without copying source documents wholesale.

### Deliverables

- Decision record model and constrained lifecycle (`proposed`, `accepted`, `rejected`, `superseded`, `archived` as needed).
- Site-scoped Forge storage schema with versioning, indexes/query strategy, and migration policy.
- Confirmed decision capture/update flow with idempotency and optimistic version conflict handling.
- Evidence reference model containing source identifiers and provenance, not full source bodies.
- Decision search scoped to issue/project or another explicit selector.
- Retention, deletion, and user privacy data-handling design for stored records.
- Issue briefing section for prior AtlasMind decisions and linked external evidence.

### Forge modules affected

- `jira:issuePanel`: add prior decision list and explicit capture/edit interaction.
- `jira:issueContext`: optional shortcut to relevant decision summary.
- `function`: decision resolver handlers.
- `storage`: add Custom Entity definitions and indexes if query needs justify them; otherwise use KVS with a documented bounded schema.
- `permissions.scopes`: only scopes required for the selected Jira APIs and any privacy/lifecycle handling.
- Forge lifecycle/privacy modules only if required by the chosen storage and Marketplace privacy flow.

### Files to create

```text
src/domain/decision/decision-record.js
src/domain/decision/decision-lifecycle.js
src/domain/evidence/evidence-reference.js
src/application/use-cases/search-decisions.js
src/application/use-cases/capture-decision.js
src/application/use-cases/update-decision.js
src/application/policies/decision-policy.js
src/adapters/forge-storage/decision-repository.js
src/shared/validation/decision-input.js
src/resolvers/decisions.js
src/frontend/issue-panel/components/DecisionList.jsx
src/frontend/issue-panel/components/DecisionForm.jsx
src/frontend/issue-panel/view-models/decision-view-model.js
```

### Files to modify

```text
manifest.yml
src/application/use-cases/build-issue-briefing.js
src/domain/context/context-briefing.js
src/frontend/issue-panel/index.jsx
src/frontend/issue-panel/components/BriefingView.jsx
src/resolvers/issue-intelligence.js
package.json                         # only for selected test/storage tooling if necessary
```

### Teamwork Graph dependencies

- None required to store or search AtlasMind-authored records.
- Evidence references must be designed to accept Teamwork Graph object IDs and relationships in Phase 3.
- Do not ingest or duplicate Jira/Confluence content to make the ledger function.

### Rovo dependencies

- None for implementation. Keep `captureDecision` as a shared use case with explicit confirmation semantics so a future Rovo action cannot bypass them.

### MCP dependencies

- None. Do not expose decision writes over MCP yet.
- Define bounded, stable search and record response contracts that can be exposed read-only later.

### Testing requirements

- Unit tests for decision lifecycle transitions, version increments, evidence validation, and domain invariants.
- Repository tests for tenant partitioning, unique keys, indexed query behavior, migrations, and idempotent writes.
- Authorization tests for record ownership/visibility and cross-site access attempts.
- Conflict tests for stale `expectedVersion` updates and duplicate idempotency keys.
- Deletion/retention tests for all stored fields, including evidence references.
- UI verification that a write is never submitted until the user confirms the exact content and linked evidence.

### Definition of Done

- Users can capture and search decisions in a specific site, and associate them with Jira/evidence references.
- Records are versioned, lifecycle-constrained, tenant-isolated, and idempotent.
- The issue briefing can surface relevant ledger decisions with provenance.
- Stored content is limited to AtlasMind-authored data and minimal pointers; retention/deletion behavior is documented and implemented for the selected storage.
- No Rovo or MCP write path exists yet.

---

## Phase 3 — Teamwork Graph Integration

### Objective

Make Teamwork Graph the relationship discovery layer that enriches issue intelligence with cross-product context, dependencies, prior decisions, and evidence-backed expert candidates where supported. Keep it behind a replaceable adapter with Jira-only fallback.

### Deliverables

- Feasibility matrix of supported curated/persisted queries, source object types, required scopes, pagination limits, and available relationship semantics.
- Typed Teamwork Graph adapter and named query catalog; no arbitrary query input from UI, Rovo, or MCP.
- Normalization from graph objects/edges into `EvidenceReference`, `Dependency`, and `OrganizationalSignal`.
- Bounded relevance ranking using relationship type, recency, status, project/team affinity, and provenance.
- Partial coverage and Graph-unavailable UI behavior.
- Feature/config switch to disable Graph retrieval without disabling Jira-only briefing.
- Expert candidate support only if available graph relations substantiate explainable contribution matching; otherwise document deferral.

### Forge modules affected

- `jira:issuePanel`: display graph-derived relationships, source paths, freshness, and coverage.
- `function`: backend resolver/use-case execution if Graph calls are made server-side.
- `permissions.scopes`: add only scopes for the queried object types/fields.
- Frontend bridge permissions only if a direct `requestTeamworkGraph()` path is chosen after feasibility review.
- No Teamwork Graph connector module in this phase; AtlasMind consumes existing graph data.

### Files to create

```text
src/domain/context/relationship.js
src/domain/context/organizational-signal.js
src/domain/context/dependency.js
src/application/use-cases/find-related-context.js
src/application/services/signal-ranking.js
src/adapters/teamwork-graph/client.js
src/adapters/teamwork-graph/query-catalog.js
src/adapters/teamwork-graph/response-normalizer.js
src/adapters/teamwork-graph/capabilities.js
src/shared/validation/teamwork-graph-response.js
src/frontend/issue-panel/components/RelatedContext.jsx
src/frontend/issue-panel/components/SignalCard.jsx
```

### Files to modify

```text
manifest.yml
src/application/use-cases/build-issue-briefing.js
src/domain/context/context-briefing.js
src/domain/evidence/evidence-reference.js
src/frontend/issue-panel/index.jsx
src/frontend/issue-panel/components/BriefingView.jsx
src/frontend/issue-panel/components/BriefingState.jsx
src/resolvers/issue-intelligence.js
src/application/policies/authorization.js
```

### Teamwork Graph dependencies

- Required. Confirm current Forge consumption API availability, release phase, supported queries/schema, scopes, rate/size limits, and permission behavior before coding against specific fields.
- Use user-context requests and curated/persisted queries. Project the minimum properties and bound pages/results.
- Treat query/response shapes as Preview-sensitive. Runtime validation and feature flags are required.
- Graph data is not a permission bypass: all source visibility remains caller-specific.
- Do not create a connector for duplicate Jira/Confluence data. A connector for an external decision system is a future separate project decision.

### Rovo dependencies

- No Rovo implementation yet. Keep signal and relationship use cases independent of UI so Phase 4 can call them.
- Define structured evidence/caveat output in the shape Rovo can cite without reparsing UI text.

### MCP dependencies

- None. Do not expose GraphQL or query-catalog internals as tools.
- Future MCP operations should invoke use cases, never the Graph adapter directly.

### Testing requirements

- Contract tests with sanitized fixtures for each selected query and all supported union/object types.
- Tests for partial GraphQL errors, malformed/unknown object types, pagination caps, timeout, rate-limit, and disabled capability.
- Authorization tests proving results vary by caller and inaccessible objects do not leak through decision references or cached snapshots.
- Ranking tests for direct relation vs similarity, freshness, conflicting decisions, and graph-only fallback.
- Manual checks in a site with Teamwork Graph enabled and in a configuration where Graph is unavailable or disabled.
- Check manifest scopes and `forge lint` after any permission/module changes.

### Definition of Done

- At least one meaningful, real Teamwork Graph relationship enriches an issue briefing with a visible provenance path.
- Every graph-derived claim links to evidence and is labeled correctly as declared, observed, or inferred.
- Users see partial coverage/fallback rather than a blank panel when Graph fails.
- Query count, traversal depth, page sizes, output size, and time budgets are bounded.
- No raw query is user supplied; no duplicate content indexing or connector is introduced.

---

## Phase 4 — Rovo Agent

### Objective

Make AtlasMind’s issue intelligence conversational in Rovo. Deliver an agent that explains decisions, dependencies, signals, and recommendations using the same permission-aware use cases and citations as the Jira UI.

### Deliverables

- Forge Rovo agent configuration and focused prompt/behavior contract.
- Narrow shared actions for getting issue intelligence, preparing/refreshing it, explaining a signal, searching decisions, and recommending next actions.
- Structured tool input/output schemas with bounds, descriptions, and safe errors.
- Evidence-grounding policy: retrieved facts vs inference, source citations, freshness, coverage, conflicts, and uncertainty.
- Agent evaluation scenarios and reviewed transcripts covering normal, ambiguous, denied, and degraded cases.
- No autonomous writes; decision capture remains user-confirmed and can be deferred from agent tools.

### Forge modules affected

- `rovo:agent`: add the curated AtlasMind agent module after confirming current manifest schema and required metadata.
- `action`: declare the Rovo-callable actions and input schemas.
- `function`: bind each action to thin handlers/shared use cases.
- `app.rovo`: include discoverability metadata when required by current Forge manifest policy; account for the announced January 2027 requirement.
- `permissions.scopes`: review all action reads; do not add agent-only broad scopes.

### Files to create

```text
src/functions/actions/get-issue-intelligence.js
src/functions/actions/prepare-issue-intelligence.js
src/functions/actions/explain-signal.js
src/functions/actions/search-decisions.js
src/functions/actions/recommend-next-actions.js
src/application/use-cases/explain-risk-signal.js
src/application/use-cases/recommend-next-actions.js
src/adapters/rovo/action-response.js
src/shared/validation/agent-action-input.js
docs/rovo-agent-behavior.md
docs/rovo-evaluation-scenarios.md
```

### Files to modify

```text
manifest.yml
src/application/use-cases/build-issue-briefing.js
src/application/use-cases/search-decisions.js
src/application/policies/authorization.js
src/domain/context/context-briefing.js
```

### Teamwork Graph dependencies

- Depends on Phase 3’s stable adapter/use-case output.
- Rovo action implementations call the application layer, which may use Teamwork Graph as the current user; they must not call unbounded queries or bypass the Graph adapter.
- Test behavior when Graph is disabled or returns partial context.

### Rovo dependencies

- Required. Confirm current `rovo:agent`/`action` manifest structures, invocation identity, availability in target development/demo sites, safety screening, and release phase before module design is finalized.
- Agent is advisory and evidence-grounded. Human confirmation is required for any future write.

### MCP dependencies

- No MCP module required yet. Actions should be transport-neutral and eligible for later MCP reuse.
- Do not make action responses depend on Rovo-only formatting.

### Testing requirements

- Action schema validation tests for missing, malformed, oversized, and unauthorized inputs.
- Agent behavior evaluations for: relevant prior decision; conflicting decisions; inaccessible sources; no signals; stale snapshot; graph unavailable; weak expert match; prompt injection in source content; unsupported demand for certainty; and request to write without confirmation.
- Verify every citation refers to an actually retrieved evidence item and every inference is labeled.
- Verify agent can report “insufficient evidence” and does not claim exhaustive organizational coverage.
- Manual end-to-end Rovo Studio/Chat testing on the intended demo site and inspect function logs for sensitive-data leakage.
- Forge lint and manifest/module validation.

### Definition of Done

- A user can ask Rovo why an issue may repeat a known mistake and receive a useful, source-linked explanation.
- Rovo’s access is no broader than the invoking user and app scopes.
- Rovo uses the same use cases, authorization, limits, and response semantics as the Jira UI.
- It clearly distinguishes source fact, inference, recommendation, coverage, and uncertainty.
- The agent cannot make unconfirmed changes to Jira or the Decision Ledger.

---

## Phase 5 — MCP Server

### Objective

Expose a small, discoverable AtlasMind MCP tool set to compatible clients and agents, reusing shared action handlers and preserving Forge identity, authorization, limits, and provenance.

### Deliverables

- One `rovo:mcp` module exposing approved actions as tools.
- `app.rovo` metadata and distinctive short tool/server naming for discovery.
- Read-only initial tool set: get issue intelligence, explain a signal, and scoped decision search; preparation/status tool only if supported and useful.
- Structured, versioned output containing source references, freshness, coverage, and caveats.
- Supported-client setup and demo instructions; note preview/compatibility limitations.
- Minimal tool-invocation audit events without logging customer content.

### Forge modules affected

- `rovo:mcp`: add exactly one server module and reference approved action keys.
- `action`: expose selected shared actions as MCP tools; avoid exposing internal admin/storage operations.
- `function`: handlers remain transport-neutral and shared with Rovo where action contracts match.
- `app.rovo`: ensure required metadata is present and correct.
- `permissions.scopes`: reuse existing scopes; add none unless a tool requires a documented new read.

### Files to create

```text
src/adapters/rovo-mcp/tool-response.js
src/shared/validation/mcp-tool-input.js
docs/mcp-tools.md
docs/mcp-client-setup.md
```

### Files to modify

```text
manifest.yml
src/functions/actions/get-issue-intelligence.js
src/functions/actions/explain-signal.js
src/functions/actions/search-decisions.js
src/shared/validation/agent-action-input.js
```

### Teamwork Graph dependencies

- Depends on Phase 3. MCP tools only call shared use cases that use the permission-aware Teamwork Graph adapter.
- Graph data and errors retain the same attribution/coverage semantics as the Jira UI and Rovo.
- MCP clients must not be treated as privileged graph callers.

### Rovo dependencies

- Depends on Phase 4’s shared actions and stabilized schemas; the MCP server may coexist with the Rovo agent.
- Sharing an action does not imply that all tools are added to every agent. Keep exposed tool set intentional.

### MCP dependencies

- Required. Confirm current Forge `rovo:mcp` module behavior, client compatibility, action limits, discovery behavior, authentication context, safety screening, and release phase.
- The Forge Rovo MCP module is distinct from building a standalone custom MCP transport server. Do not add an external server unless a separately approved requirement makes Forge exposure insufficient.

### Testing requirements

- Tool schema tests for required fields, bounds, invalid selectors, arbitrary query rejection, and versioned output.
- Authorization tests across users, projects, hidden issues, and sites.
- Test result-size limits, cursor behavior, duplicate requests, and safe partial errors.
- Ensure no raw source content or secrets are emitted to audit logs.
- End-to-end compatible-client discovery and tool invocation test using a safe demo issue.
- Validate that MCP cannot trigger unconfirmed write paths.
- Forge lint after manifest changes.

### Definition of Done

- A compatible MCP client can discover and call the documented read tools.
- Results are structured, bounded, source-linked, and consistent with UI/Rovo results.
- Tool calls enforce caller/site authorization and never accept arbitrary Cypher/GraphQL or tenant identity.
- MCP tools expose only explicitly approved actions; no hidden write/admin operation is reachable.
- Compatibility limitations and setup steps are documented.

---

## Phase 6 — Marketplace Hardening

### Objective

Prepare AtlasMind for trustworthy, supportable Marketplace publication and a Codegeist-ready demonstration. Harden lifecycle, privacy, security, accessibility, performance, operations, documentation, and listing claims across the completed product.

### Deliverables

- Marketplace submission checklist and release runbook.
- Privacy/security documentation covering data accessed, stored, retention, deletion, AI use, external egress, subprocessors, and residency claims.
- Admin setup and minimum-permission explanation.
- Install, upgrade, uninstall, and stored-data cleanup behavior with schema migration strategy.
- Rate-limit, timeout, retry, stale snapshot, and degraded dependency behavior.
- Dependency inventory and vulnerability remediation process.
- Accessible, polished UI and localized/clear errors where required by product scope.
- Observability and support playbook with privacy-safe diagnostics.
- Marketplace listing copy/screenshots/video and Codegeist demo scenario showing issue-created preparation plus on-open fallback, Teamwork Graph provenance, Rovo, and MCP.
- Runs on Atlassian and data-residency claims verified against current eligibility and actual data flows before they appear in listing materials.

### Forge modules affected

- All shipped modules, especially `jira:issuePanel`, `jira:issueContext` (if retained), `trigger`, `action`, `rovo:agent`, and `rovo:mcp`.
- `trigger` lifecycle/privacy events as required for data handling and retention.
- `permissions.scopes`, `permissions.external`, storage declarations, and app metadata.
- `app.rovo` and listing metadata aligned with current manifest requirements.

### Files to create

```text
docs/marketplace-readiness-checklist.md
docs/privacy-and-data-handling.md
docs/security-architecture.md
docs/support-runbook.md
docs/release-runbook.md
docs/demo-script.md
docs/mcp-tools.md                  # if not completed in Phase 5
```

Add automated privacy/lifecycle, accessibility, and integration test files within the selected test layout as implementation coverage is completed.

### Files to modify

```text
manifest.yml
package.json
src/application/policies/retention.js
src/application/policies/authorization.js
src/adapters/forge-storage/decision-repository.js
src/resolvers/issue-intelligence.js
src/functions/actions/*             # all exposed action handlers
src/frontend/issue-panel/*           # all shipped user surfaces
```

Modify exact manifest modules only after confirming current Forge requirements. Do not add broad scopes or egress just to simplify listing/demo behavior.

### Teamwork Graph dependencies

- Requires verified support state, schema/query stability, scope list, pagination and rate limits, permission semantics, and graceful disable behavior.
- Explain Graph-derived data flows and limitations in privacy/support docs.
- Do not market Graph features as exhaustive or guaranteed if underlying API is Preview, permission-filtered, or partial.
- Any connector remains out of scope unless independently designed and reviewed.

### Rovo dependencies

- Requires verified availability, invocation permissions, safety review, agent prompt/evaluation results, and documented human-control behavior.
- Describe how the agent uses customer data and where it is processed according to current Atlassian terms and product behavior.
- Ensure disable/degradation and support procedures are clear to site admins.

### MCP dependencies

- Requires current module/client compatibility confirmation and approved tool catalog.
- Document authentication/authorization boundary and tool data handling.
- Remove or disable any tool that cannot meet Marketplace support and privacy requirements.

### Testing requirements

- Full unit, adapter contract, integration, and end-to-end regression suites for supported paths.
- Install/upgrade/uninstall and storage schema migration checks.
- Privacy deletion/retention and site-isolation checks.
- Permission matrix testing: admin/user, permitted/restricted issue, missing product access, Graph unavailable, Rovo unavailable, MCP client not configured.
- Performance and resilience tests for cold/warm issue panel, Graph latency, trigger retries/duplicates, rate limits, and oversized results.
- Accessibility review of UI states and navigation.
- Dependency vulnerability review and documented remediation of release blockers.
- Final `forge lint`; test deploy/install only in authorized development environments. Follow manifest scope/egress redeploy and reinstall requirements.
- Human review of Marketplace privacy/security claims, listing assets, and Codegeist eligibility/deadline.

### Definition of Done

- Marketplace documentation accurately matches actual data collection, storage, retention, deletion, egress, and AI behavior.
- The app can be installed, upgraded, and uninstalled without data corruption or undocumented orphaned data.
- All user/agent/client entry points have a tested authorization matrix and graceful failure behavior.
- No unresolved security, privacy, accessibility, or critical reliability defects remain for the release scope.
- Marketplace listing and Codegeist demo claims are supported by demonstrated behavior.
- Support, incident, vulnerability, release, and rollback processes are documented.

---

## Coding-agent handoff protocol

For each phase, a coding agent should:

1. Read the EDD, this plan, root `AGENTS.md`, current manifest, package metadata, and all affected source files.
2. Report the exact phase scope and any mismatch between this plan and the repository before editing.
3. Implement only that phase’s deliverables, preserving unrelated user changes.
4. Add or update the phase’s planned tests and execute the required verification for that implementation task.
5. Review the manifest diff and scope impact; run `forge lint` after manifest changes.
6. Summarize files changed, behavior delivered, verification results, known limitations, and whether the phase Definition of Done is met.
7. Do not silently begin the next phase. Start it only when explicitly requested or included in the same task authorization.

## External platform references

- [Forge Jira events](https://developer.atlassian.com/platform/forge/events-reference/jira/)
- [Forge trigger module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/)
- [Teamwork Graph curated queries](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/)
- [Teamwork Graph API overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/)
- [Forge Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)
- [Forge manifest reference](https://developer.atlassian.com/platform/forge/manifest-reference/)
- [Forge Marketplace security](https://developer.atlassian.com/platform/forge/security/)
- [Forge Marketplace listing guide](https://developer.atlassian.com/platform/forge/listing-forge-apps/)
- [Codegeist 2026 challenge](https://codegeist2026.devpost.com/)
