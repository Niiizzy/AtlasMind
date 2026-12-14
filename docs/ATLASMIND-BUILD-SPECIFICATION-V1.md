# AtlasMind Build Specification V1

**Status:** Authoritative development specification  
**Version:** 1.0  
**Date:** 12 December 2026  
**Platform:** Atlassian Forge for Jira Cloud  
**Product definition:** **An Organizational Memory and Risk Prevention Platform powered by Teamwork Graph.**

## Authority and scope

This document consolidates and governs implementation decisions previously described in the [Engineering Design Document](ENGINEERING-DESIGN-DOCUMENT.md), [Reconciled Architecture Addendum](RECONCILED-ARCHITECTURE-ADDENDUM.md), and [Implementation Plan](ATLASMIND-IMPLEMENTATION-PLAN.md). For V1 implementation, use this specification when earlier documents differ. The earlier documents remain design history, not competing sources of requirements.

This is a build guide, not implementation code. It defines product behavior, architecture, contracts, implementation order, and acceptance criteria. Platform references reflect the sources checked for this version; verify release phase, manifest schema, scopes, and contest rules when starting each integration phase.

## 1. Product Vision

AtlasMind gives Jira work the organizational memory needed to make better decisions before implementation begins. It connects current work to relevant prior decisions, related work, dependencies, expertise, and evidence-backed risk signals. It explains why each signal matters and recommends a next step for a human to choose.

**Product promise:** When a Jira issue is created or opened, AtlasMind prepares or presents the most relevant organizational context before the team commits to a path.

AtlasMind is proactive, evidence-led, permission-aware, human-governed, and Forge-first. It uses Teamwork Graph as a relationship discovery layer and does not create a duplicate content lake.

Measure outcomes rather than AI feature count: time to find prior decisions or relevant contributors; prior-decision views before implementation; user-rated usefulness; citation coverage, stale-source rate, and briefing freshness; and pilot trends in repeated incidents or reopened decisions. Do not claim causation until pilot evidence supports it.

## 2. Problem Statement

Teams start Jira work without knowing what the organization has already learned. Prior decisions live in separate issues, Confluence pages, project plans, and connected tools. Dependencies and ownership are hard to see. Teams repeat rejected approaches, miss blockers, consult the wrong experts, and discover constraints late.

Jira records work but does not assemble organizational memory into a timely, explainable briefing. Generic summaries restate issue text without finding the relationships and historical evidence that change what a team should do. AtlasMind closes this gap by connecting issue work to Teamwork Graph relationships and confirmed decision memory, then presenting evidence-backed signals in Jira before execution proceeds.

## 3. Primary User Journey

**Primary user:** An engineer, tech lead, product manager, or incident lead starting or refining a Jira issue.

1. A Jira issue is created or materially updated.
2. A Forge issue event starts bounded, best-effort context preparation. Jira creation is never blocked.
3. AtlasMind gathers authorized Jira context, relevant decision records, and selected Teamwork Graph relationships; it normalizes these into evidence and signals.
4. The user opens the issue. The AtlasMind panel shows the latest snapshot and its freshness/coverage. If none exists or it is stale, the panel requests a fresh briefing and shows a preparing state.
5. The user sees relevant decisions, dependencies, any supported expert candidate, risks/open questions, and next steps. Each item explains its relevance and links to evidence.
6. The user opens a source, refreshes context, provides feedback, or follows a recommendation.
7. If the user captures a decision, AtlasMind previews the exact record and evidence, waits for confirmation, then stores it for later discovery.
8. The same shared briefing and explanation capabilities become available through Rovo and read-only MCP tools in later phases.

Forge trigger delivery is asynchronous and may take up to three minutes. Therefore proactive preparation is best-effort; on-open refresh is the dependable user-facing path. [Forge trigger behavior](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/)

## 4. MVP Scope

The integrated MVP consists of Phases 1–3 below. It must deliver useful, evidence-backed issue intelligence from Jira, AtlasMind’s confirmed Decision Ledger, and a narrow Teamwork Graph query catalog.

### Include

- A polished Jira issue panel as the primary surface. Keep `jira:issueContext` only if user testing validates its discoverability value.
- Request-time briefing and best-effort preparation on issue creation; add issue-update triggers only for selected meaningful changes.
- Jira issue context, sources, freshness/coverage, refresh, and loading/empty/partial/error states.
- Decision Ledger read/search and explicitly confirmed capture with versioning and evidence references.
- A limited set of curated Teamwork Graph relationships tied to a concrete use case.
- Deterministic signals for relevant prior decisions, declared dependencies, and missing context/open questions.
- One cautious, explainable risk assessment pattern only when supported by evidence. Show rationale and uncertainty; do not show an uncalibrated percentage or opaque overall score.
- Expert candidates only if graph relationships support explainable contribution matching; otherwise defer.
- Forge storage for AtlasMind-authored decision metadata and short-lived derived snapshots. No baseline external data egress.
- Jira-only fallback and truthful partial coverage when Teamwork Graph is unavailable.

### Codegeist extensions

Complete Phase 4 (Rovo) and Phase 5 (MCP) before submission when current technical availability and official rules allow. They extend the same domain and security model; they are not separate products.

### Out of scope for V1

- Broad enterprise search or a duplicate content/vector index.
- A Teamwork Graph connector, including re-ingesting Jira/Confluence objects.
- Automatic Jira comments, assignments, or field updates.
- Autonomous Rovo/MCP writes or unconfirmed decision capture.
- Opaque risk scores, uncalibrated prediction claims, productivity scoring, or unexplainable expert rankings.
- Multi-product UI beyond Jira.
- Third-party model-provider egress.
- Arbitrary Cypher/GraphQL tools or unrestricted cross-site search.

## 5. System Architecture

Use a Forge modular monolith. The Jira panel, trigger, Rovo actions, and MCP tools invoke shared application use cases. Domain rules are independent of Forge APIs. Jira, Teamwork Graph, Forge storage, Rovo/MCP, and observability are adapters.

```mermaid
flowchart LR
  EV[Jira created/updated event] --> TR[Forge trigger]
  TR --> PREP[Prepare intelligence use case]
  USER[Jira user] --> UI[Issue panel]
  UI --> APP[Forge application/resolver layer]
  APP --> AUTH[Authorization and tenant context]
  AUTH --> JIRA[Jira adapter as user]
  AUTH --> TWG[Teamwork Graph adapter as user]
  APP --> LEDGER[Decision Ledger service]
  LEDGER --> STORE[Forge storage]
  JIRA --> SIGNAL[Signal and relevance services]
  TWG --> SIGNAL
  LEDGER --> SIGNAL
  SIGNAL --> SNAP[Issue intelligence snapshot]
  SNAP --> UI
  ROVO[Rovo agent] --> ACTION[Shared action handlers]
  MCP[MCP client] --> ACTION
  ACTION --> APP
```

**Layer boundaries:**

- **Experience:** Forge UI Kit issue panel; optional issue context shortcut.
- **Application:** use cases coordinate policies, domain services, and ports.
- **Domain:** decision, evidence, signal, dependency, risk, expert, and snapshot rules; no Forge imports.
- **Adapters:** Jira REST, Teamwork Graph, Forge storage, actions, observability.
- **Platform entry points:** resolvers, trigger functions, Rovo actions, MCP module, manifest.

Triggers perform bounded preparation and tolerate delay, duplicates, self-generated events, and incomplete payloads. Snapshots are derived, short-lived, and replaceable. They never grant authorization. Combined briefing orchestration belongs behind an application boundary; direct frontend Jira bridge calls are acceptable only when they simplify a user-scoped interaction.

## 6. Domain Model

### Bounded contexts

- **Work Context:** Jira and Teamwork Graph work objects and relationships; source data remains in Atlassian products.
- **Decision Ledger:** Explicitly captured or confirmed AtlasMind decision records and lifecycle.
- **Organizational Signals:** Observations about prior decisions, dependencies, knowledge gaps, and possible risks.
- **Briefing:** Derived issue intelligence snapshot with evidence, freshness, and coverage.
- **Governance:** Site settings, authorization, retention, privacy, and feature switches.

### Core entities and invariants

| Type | Principal fields | Invariant |
|---|---|---|
| `DecisionRecord` | Site-scoped ID, title, statement, status, version, timestamps, optional owner reference | Only confirmed records count as AtlasMind decisions; updates increment version. |
| `EvidenceReference` | Source product/type/ID, canonical URL, relationship, provenance, observed/checked timestamps | Pointer only; does not imply cached content or access. Reauthorize before display. |
| `IssueContext` | Platform-derived issue/project IDs and minimal selected fields | Never trust arbitrary client-supplied tenant/issue identity. |
| `Dependency` | Source/target references, type, declared/inferred flag, provenance, freshness | Similarity is not a blocking dependency. |
| `OrganizationalSignal` | Type, evidence references, rationale, provenance, observedAt, expiry | Every signal has evidence and freshness. |
| `RiskAssessment` | Issue, category/severity band, supporting/contradicting evidence, coverage, generatedAt/expiry | Advisory; no unsupported certainty or uncalibrated numeric score. |
| `ExpertCandidate` | User reference, contribution evidence, rationale, freshness | Include only when source relationships support explainable matching. |
| `RecommendedAction` | Description, evidence basis, optional target, confirmation requirement | Advisory; writes require explicit confirmation. |
| `IssueIntelligenceSnapshot` | Issue, version, summary, decisions, dependencies, signals, experts, recommendations, sources, generatedAt, expiresAt, coverage | Derived and disposable; never an authorization cache. |

Decision lifecycle: `proposed → accepted/rejected → superseded`, with `archived` for lifecycle management. Source-native decisions remain evidence references until explicitly normalized into the Ledger.

## 7. Folder Structure

Create incrementally as phases require; do not perform a large up-front move.

```text
src/
  frontend/issue-panel/{index.jsx,components/,view-models/}
  frontend/shared/
  functions/{resolvers/,triggers/,actions/}
  application/{use-cases/,policies/,services/}
  domain/{context/,decision/,evidence/,signal/,risk/,expert/,shared/}
  adapters/{jira/,teamwork-graph/,forge-storage/,rovo/,observability/}
  shared/{errors/,validation/,limits.js}
manifest.yml
docs/ATLASMIND-BUILD-SPECIFICATION-V1.md
```

Resolvers, triggers, and actions stay thin. Avoid separate deployable services or new dependencies without evidence that they are needed.

## 8. Teamwork Graph Design

Teamwork Graph is the relationship discovery layer for the flagship workflow. Consume existing relationships first; do not mirror the graph or create an MVP connector.

- Before implementation, inspect the current Graph schema/catalog and verify supported queries, object types, scopes, pagination, response shape, and availability.
- Anchor a small query catalog on the current Jira work item and select relationships that support the MVP: related work/dependencies, relevant decision knowledge, and optionally evidence-backed contributors.
- Prefer curated queries; use persisted queries if a required traversal is missing. Do not introduce new raw `cypherQuery` usage.
- Use backend `asUser()` or current-user bridge calls. Results are permission-filtered for the caller. Request scopes for the starting and returned object types. [Curated queries](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/)
- Bound result count and traversal; curated query `first` is capped at 25. Use cursors and stop at the context budget.
- Normalize graph data into domain references and signals, preserving concrete object type, IDs, links, relationship, and provenance.
- Rank with inspectable factors: relationship, recency, status/outcome, and project/team affinity. Explain relevance in the UI.
- On Graph unavailability, return Jira-only/partial results with explicit coverage.
- Keep GraphQL inside `adapters/teamwork-graph`; runtime-validate response shapes and retain a disable/fallback path.

No connector in V1. A future external-source connector requires distinct customer authorization, ownership, ACL/user-link mapping, incremental sync, idempotency, deletion/revocation handling, retry, and operational support. Verify Preview status and schema before each release. [Teamwork Graph overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/) [Limitations](https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/)

## 9. Jira Module Design

### `jira:issuePanel` — primary module

Show, in order: top evidence-backed signal; relevant prior decisions; related work and declared dependencies; supported expert candidate; risk/open questions with rationale, freshness, and uncertainty; suggested next steps; sources, refresh, and feedback controls. Keep the first view concise with progressive disclosure.

States: loading/preparing, ready, partial, no signals found, stale, recoverable error. “No signals found” must report scope/coverage rather than imply no organizational knowledge exists.

### Supporting modules

- **`trigger`:** Start with `avi:jira:created:issue` preparation. Add updated events only for meaningful changes and with self-generated-event filtering. Handler is bounded and idempotent; do not assume the event contains all needed fields.
- **`jira:issueContext`:** Keep only as a validated compact shortcut; otherwise remove to avoid duplicate entry points.
- **`jira:issueViewBackgroundScript`:** Remove the generated random timer and companion demo panel. Reintroduce only for a measured requirement.
- **`function`/resolvers:** Request-time briefing, decisions, and admin use cases; derive identity/site from Forge context.

The current generated manifest has an issue context, two issue panel registrations (one appears tied to the background-script example), and a background script. Verify resource/module semantics before changing it. Do not preserve generated wiring without a product reason.

## 10. Rovo Agent Design

Rovo provides conversational explanation over the same issue intelligence. It explains why a decision, dependency, risk, or contributor may matter and suggests next steps with sources.

Shared actions: `get-issue-intelligence`, `prepare-issue-intelligence`, `explain-signal`, `search-decisions`, `recommend-next-actions`; defer `capture-decision` or require explicit confirmation, authorization, and idempotency.

Agent rules: cite retrieved sources and timestamps; distinguish facts, inferred relationships, assessments, and recommendations; report freshness, coverage, conflicts, and uncertainty; say when evidence is insufficient; treat source content as untrusted data; never assign, edit, or capture without confirmation. Keep schemas/results narrow and reuse application use cases.

Before implementation verify current `rovo:agent` and `action` manifest schemas, invocation identity, scopes, safety checks, and target-site support. When `rovo:mcp` is present, include current `app.rovo` discovery metadata as required. [Forge `app.rovo` announcement](https://developer.atlassian.com/changelog/?rl_entry=5634d8d42d55)

## 11. MCP Design

Expose one Forge `rovo:mcp` module that references selected action keys. Share handlers/use cases with Rovo; do not build a separate transport server or duplicate domain logic for V1.

Initial read-only tools:

- `atlasmind_get_issue_intelligence`
- `atlasmind_explain_signal`
- `atlasmind_search_decisions`
- Optional `atlasmind_prepare_issue_intelligence` if async status is useful to compatible clients.

Do not expose decision capture in the initial MCP release. Inputs must be scoped and bounded; reject arbitrary tenant IDs, Cypher/GraphQL, unrestricted search, or storage access. Outputs are structured/versioned and include sources, timestamps, coverage, and caveats. Shared action policy enforces caller/site authorization. Log only minimal tool/outcome metadata. Document supported clients and setup based on current Forge MCP behavior. [Forge Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)

## 12. Security Requirements

### Identity and authorization

- Derive site and user from Forge invocation context.
- Use `.asUser()` or current-user bridge APIs for Jira/Graph user reads.
- Never fall back to app credentials to reveal content unavailable to the user.
- For app-context storage operations, verify user/admin authorization before mutation or disclosure.
- Reauthorize all source references and snapshot contents on each display/action; cached context cannot authorize access.
- Protect admin settings, retention, export, and deletion with administrator checks.

### Data and AI safety

- Minimize scopes, stored data, Graph traversals, output sizes, and logs.
- No third-party model-provider egress in V1 baseline.
- Treat source text as prompt-injection-capable untrusted input; model output cannot authorize tools or override policy.
- Validate structured outputs and ensure citations map to retrieved evidence.
- Never log raw invocations, source text, prompts, answers, or secrets.
- No unsolicited writes. All consequential actions require explicit confirmation.

### Platform controls

- Site-scope storage and test tenant isolation.
- Enforce input, page, query, invocation-time, and output limits.
- Use idempotency and tolerate duplicate/out-of-order triggers.
- Keep secrets out of source/manifest; use Forge secure configuration if a future integration needs credentials.
- Maintain dependency, incident, vulnerability, and data-handling processes.
- Accurately state Marketplace security, privacy, egress, and residency behavior; do not claim eligibility without verifying actual requirements.

## 13. Storage Model

Use Forge storage for AtlasMind-owned data. Use Custom Entities if indexed query needs justify them; otherwise use KVS for small bounded settings. Access storage from backend functions using Forge app context.

| Record | V1 storage and fields | Retention rule |
|---|---|---|
| Site configuration | KVS/config entity keyed by Forge site context | Settings only; clear on uninstall as applicable. |
| Decision Ledger | Custom Entity when indexed/versioned search requires it; otherwise documented bounded KVS schema | Confirmed text, status, version, timestamps, minimal owner reference, evidence pointers; site partitioned. |
| Evidence reference | Bounded relation fields or separate indexed entity | IDs, types, URL, relationship/provenance, timestamps only; no source body. |
| Intelligence snapshot | Short-lived site+issue keyed entity/KVS record | Derived fields, schema version, source timestamps, expiry, coverage; never authorization cache. |
| User feedback | Minimal record if needed for relevance improvement | Feedback category, target reference, timestamp, minimal attribution; documented retention. |
| Operational logs | Forge logs/approved observability | Minimal metadata only; no customer text or secrets. |

All persistent records are site-scoped and schema-versioned. Define migration, uninstall cleanup, retention, deletion/reporting, and stale-reference behavior before Marketplace release. No embeddings or broad content index in V1.

## 14. API Contracts

These use cases are the stable internal contract shared by UI, trigger, Rovo, and MCP entry points.

| Use case | Input | Output | Rules |
|---|---|---|---|
| `buildIssueBriefing` | Platform-derived issue identity; bounded sections/freshness option | Snapshot view: issue, summary, decisions, dependencies, signals, experts, recommendations, evidence, generated/expiry times, coverage | Read-only; validate identity against Forge context; authorized sources only. |
| `prepareIssueIntelligence` | Validated issue from event or authorized request; idempotency key | `{ status, snapshotId?, requestedAt, reason? }` | Bounded and duplicate-safe; async completion is not guaranteed immediately. |
| `searchDecisions` | At least one issue/project selector or bounded query; status/cursor/limit | `{ items, nextCursor?, coverage }` | Clamp page size; no cross-site search; authorize source-linked records. |
| `explainSignal` | Validated issue and signal IDs | `{ signal, rationale, evidence[], freshness, caveats[] }` | Re-fetch/re-authorize; no unsupported causal claims. |
| `recommendNextActions` | Authorized issue/snapshot reference | `{ actions[], evidence[], coverage }` | Advisory only; no writes. |
| `captureDecision` | Confirmed title/statement, issue, evidence IDs, expected version, idempotency key | `{ decisionId, version, status, createdAt }` | UI-only in MVP; explicit confirmation, authorization, bounds, and idempotency. |

Stable error categories: `INVALID_INPUT`, `NOT_AUTHORIZED`, `NOT_FOUND_OR_HIDDEN`, `SOURCE_UNAVAILABLE`, `GRAPH_UNAVAILABLE`, `STALE_CONTEXT`, `RATE_LIMITED`, `CONFLICT`, `INTERNAL`. Use safe messages and correlation IDs. Do not return stack traces or leak hidden-resource existence. Use cursors and fixed result limits.

## 15. Implementation Order

Implement sequentially. The MVP is complete at the end of Phase 3. Rovo and MCP are Codegeist extensions; Phase 6 hardens the full submitted product.

### Phase 1 — Issue Intelligence foundation

Replace generated UI/resolver placeholders with the issue panel, platform-derived issue context, request-time Jira-only briefing, shared application/domain boundaries, safe UI states, and initial tests. Remove the random background example. Add issue-created trigger only after request-time behavior and idempotent preparation are defined.

**Teamwork Graph:** None; define adapter boundary. **Rovo/MCP:** None; stabilize transport-neutral contracts.  
**Gate:** Useful Jira-only briefing works on real issues; source links, authorization, fallback, tests, and manifest validation are complete.

### Phase 2 — Decision Memory Layer

Add site-scoped, versioned Decision Ledger, evidence references, lifecycle, scoped search, confirmed capture/update, idempotency, and retention/deletion design.

**Teamwork Graph:** None required; reference schema accepts graph IDs/provenance. **Rovo/MCP:** None; no write tools.  
**Gate:** Authorized users can capture/search records; no cross-site access or stale-version overwrite; records surface with provenance.

### Phase 3 — Teamwork Graph Integration (MVP completion)

Validate query catalog/scopes; implement bounded adapter, normalizer, deterministic signals/ranking, coverage/freshness, Graph disable switch, and Jira-only fallback.

**Teamwork Graph:** Required; user context, curated/persisted queries, runtime validation; respect 25-result curated page cap. **Rovo/MCP:** None; retain stable shared output.  
**Gate:** A real graph relationship powers a relevant source-linked signal; permission variation and fallback are verified.

### Phase 4 — Rovo Agent

Add focused agent, shared actions for get/prepare/explain/search/recommend, grounding behavior, narrow schemas, and evaluation scenarios. No autonomous writes.

**Teamwork Graph:** Use Phase 3 through shared use cases. **Rovo:** Required; verify current module and target-site support. **MCP:** No dependency; keep actions transport-neutral.  
**Gate:** Agent cites evidence, distinguishes fact/inference, handles missing/conflicting/inaccessible sources, and refuses unconfirmed writes.

### Phase 5 — MCP Server

Add one `rovo:mcp` module for selected read-only actions, `app.rovo` metadata, schemas, discovery/setup docs, minimal audit events, and client demo.

**Teamwork Graph:** Use shared Phase 3 path. **Rovo:** Reuse compatible Phase 4 actions. **MCP:** Verify module/auth/client behavior; do not build standalone server.  
**Gate:** Compatible client discovers/calls bounded tools; outputs match UI/Rovo; authorization and no-write boundary hold.

### Phase 6 — Marketplace Hardening

Complete lifecycle, privacy/deletion, migration, scopes, security/accessibility/performance/resilience, support/release runbooks, listing assets, and Codegeist demo package.

**Teamwork Graph/Rovo/MCP:** Reverify support state, scopes, limits, data handling, safety, client compatibility, and accurate claims.  
**Gate:** Marketplace readiness evidence, privacy/security claims, test results, support processes, and end-to-end demo complete. Deployment or publication requires separate authorization and current rules.

### Phase file planning guide

Create files only as phase work needs them. Suggested module/file mapping:

| Phase | New areas | Existing areas to change |
|---|---|---|
| 1 | `application/use-cases/build-issue-briefing`, `domain/context`, `adapters/jira`, `functions/resolvers`, `frontend/issue-panel`, validation/errors | `manifest.yml`, existing `src/resolvers/*`, `src/jira-issue-*.js`, `src/frontend/main-ui-kit/*` (remove obsolete registrations only after verifying references) |
| 2 | `domain/decision`, `domain/evidence`, decision use cases, `adapters/forge-storage`, Decision Ledger UI | `manifest.yml` storage/scopes as needed, briefing use case and issue panel |
| 3 | `domain/context/{relationship,dependency,organizational-signal}`, `application/services/signal-ranking`, `adapters/teamwork-graph` | `manifest.yml` scopes, briefing use case, authorization, panel and resolver |
| 4 | `functions/actions`, `adapters/rovo`, Rovo behavior/evaluation docs | `manifest.yml` actions/agent/`app.rovo`, shared use cases |
| 5 | MCP response/validation docs and client guide | `manifest.yml` `rovo:mcp`, selected action definitions, `app.rovo` |
| 6 | privacy, security, Marketplace, support, release, demo docs; lifecycle tests | all shipped modules, storage policies, `manifest.yml`, `package.json` scripts/tooling as justified |

The generated project currently has `jira:issueContext`, two `jira:issuePanel` entries, `jira:issueViewBackgroundScript`, one resource with three entries, and two placeholder resolver modules. Inspect actual files and current Forge requirements before refactoring. Testing tools are not currently declared in `package.json`; select and install a test tool only when implementing the phase that establishes tests.

## 16. Definition of Done

### Product and Codegeist

- A realistic Jira issue shows how organizational knowledge changes a decision or next step.
- At least one meaningful Teamwork Graph relationship and one confirmed Decision Ledger record are demonstrated with source links.
- The product has a coherent, polished UI and handles empty, partial, stale, denied, and error states.
- Impact is tied to a named persona/workflow and backed by pilot evidence or labeled as a hypothesis.
- The recorded pitch demonstrates the end-to-end product and communicates problem, user, differentiator, and outcome.
- Rovo/MCP bonus entries are demonstrated when current availability and rules permit.

Codegeist 2026 lists five equally weighted criteria: technological implementation, design, potential impact, innovation/idea, and presentation. It lists bonus prizes for Rovo/Assignable agents, Atlassian MCP, Teamwork Graph integration, and Marketplace publication. Confirm current rules and deadlines before submission. [Official Codegeist 2026 challenge](https://codegeist2026.devpost.com/)

### Engineering and trust

- Generated Hello World and random background behavior are absent from the shipped experience.
- All user/agent/client reads are permission-aware, tenant-scoped, bounded, and source-linked.
- Every signal has provenance/freshness; inference and uncertainty are labeled.
- Snapshots never grant authorization; logs contain no source content or secrets.
- Writes are confirmed, authorized, and idempotent; no unsolicited Jira writes occur.
- Teamwork Graph, Rovo, and MCP failures degrade safely and truthfully.
- Storage is minimized, versioned, tenant-isolated, and covered by retention/deletion behavior.
- Manifest scopes are minimal and justified; manifest changes pass `forge lint`.
- Domain, authorization, adapter contract, lifecycle, and end-to-end tests pass for the release scope.
- Marketplace claims on privacy, security, residency, AI, and egress match actual behavior.

Before V1 release, retain phase sign-offs, permission/data-flow review, lint/test evidence, install/upgrade/uninstall and deletion walkthroughs, Rovo/MCP evaluation evidence when included, and the final demo/listing/support material.

## Official platform references

- [Codegeist 2026 judging criteria and prizes](https://codegeist2026.devpost.com/)
- [Forge trigger module and delivery delay](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/)
- [Jira Forge events](https://developer.atlassian.com/platform/forge/events-reference/jira/)
- [Teamwork Graph curated queries, permissions, pagination](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/)
- [Teamwork Graph API overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/)
- [Forge Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)
- [Forge manifest reference](https://developer.atlassian.com/platform/forge/manifest-reference/)
- [Forge Marketplace security](https://developer.atlassian.com/platform/forge/security/)
- [Forge Marketplace listing guide](https://developer.atlassian.com/platform/forge/listing-forge-apps/)
