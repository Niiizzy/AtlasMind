# AtlasMind Engineering Design Document

**Status:** Proposed architecture  
**Project:** AtlasMind  
**Platform:** Atlassian Forge for Jira Cloud  
**Date:** 12 December 2026

> **Design premise:** AtlasMind turns Jira work into organizational memory: it shows the evidence, relationships, and prior decisions relevant to an issue, then makes that context usable by people and agents. The product should earn trust through traceable sources, permission-aware retrieval, and explicit human control.

## 1. Executive Summary

AtlasMind is currently a scaffold rather than a functioning product. The generated app declares Jira issue context, issue panel, and issue view background script modules, but their UIs/resolvers are illustrative placeholders. This document proposes evolving it into a Jira-first decision intelligence application.

The initial product should answer a focused question from the issue view: **“What organizational context and prior decisions should inform this work?”** For a Jira issue, AtlasMind will gather relevant Jira and (where permissions and product installation allow) cross-product context through Teamwork Graph, show cited evidence and decision relationships, and provide a concise explainable briefing. Users can capture or confirm a decision record in a later release. A Rovo agent will compose briefings and answer grounded questions using narrow actions; an MCP module will expose the same safe, structured capabilities to compatible clients.

Recommended principles:

- Keep Jira as the entry point and system of record for Jira work; do not create an opaque duplicate index of customer content.
- Query Teamwork Graph as the relationship-aware context layer where supported. Treat its Preview API and evolving schema as a replaceable adapter behind a domain port.
- Use `asUser()` for product data retrieval wherever the interaction is user initiated. Enforce authorization again at every backend boundary and never rely on cached context as authorization.
- Store only AtlasMind-authored decision metadata and operational state in Forge storage. Keep durable source evidence as product references and fetch it at read time.
- Make every generated conclusion cite source objects, timestamps, and confidence/coverage caveats. Users must be able to inspect source material in its originating product.
- Design the MCP and Rovo action surface around read-only, task-specific operations first. Treat writes as explicit, confirmed, idempotent commands.
- Aim for Runs on Atlassian by keeping data processing and storage inside Forge and avoiding external egress unless a later, separately reviewed feature requires it.

Codegeist 2026 scores the submission equally across technological implementation, design, impact, innovation, and presentation. Its additional prizes include Rovo/Assignable agents, Atlassian MCP, Teamwork Graph integration, and Marketplace publication. AtlasMind should therefore demonstrate one polished end-to-end workflow that visibly exercises all three integrations, not a set of disconnected feature checkboxes. [Codegeist 2026 challenge and judging criteria](https://codegeist2026.devpost.com/)

## 2. Current Architecture Analysis

### Repository evidence

The inspected project contains root `AGENTS.md`, `manifest.yml`, `package.json`, and these source files:

```text
src/
  jira-issue-context.js
  jira-issue-panel.js
  frontend/main-ui-kit/
    jira-issue-context.jsx
    jira-issue-panel.jsx
    jira-issue-view-background-script.jsx
    jira-issue-view-background-script-bs/index.jsx
    jira-issue-view-background-script-ip/index.jsx
  resolvers/
    jira-issue-context.js
    jira-issue-panel.js
```

There is no `docs/` directory or referenced `docs/CODEX-NAVIGATION-GUIDE.md` in the inspected workspace at the time of writing.

### Manifest and generated Jira modules

The manifest defines:

- `jira:issueContext` with key `jira-issue-context`, backed by `main-ui-kit/entry` and resolver `resolver`.
- `jira:issuePanel` with key `jira-issue-panel`, backed by `main-ui-kit/entry-2` and resolver `resolver-2`.
- A second `jira:issuePanel` key `jira-issue-view-background-script-ip`, backed by the `entry-3` resource. This appears to be generated as the display companion for the background-script example.
- `jira:issueViewBackgroundScript` with key `jira-issue-view-background-script-ivbgs`, also backed by `entry-3`.
- Two function handlers and one resource with three entries.
- Forge Node.js 24 runtime, 256 MB memory, ARM64 architecture.

The titles, labels, descriptions, and responses are “Hello World” examples. The manifest does not declare product scopes, storage entities, event triggers, Rovo modules, MCP modules, Teamwork Graph connector configuration, or app discovery metadata. The dual registration of the `entry-3` resource is a generated pattern that should be verified against Forge module semantics before retaining; it is not a product architecture decision.

### Source and package findings

- Both resolvers define a `getText` function that logs the full request and returns a constant string. Logging raw invocation payloads should not survive production hardening.
- Both UI surfaces render placeholder text, invoke `getText`, and have no issue-specific context, loading failure path, empty state, or source references.
- The background script emits random numbers on a one-second interval and the companion panel displays them. This is demo code, not a suitable app data flow. The timer should not be reused for synchronization or persistence.
- Frontend uses `@forge/react`, `@forge/bridge`, and React 18.2. `AGENTS.md` requires UI Kit components from `@forge/react` only, prohibits `@forge/ui` and third-party React components, and notes `DynamicTable` rather than `Table`.
- The root `AGENTS.md` specifies idiomatic JavaScript, minimum scopes, prefer `asUser()` for product APIs, and Forge storage only through backend resolvers using app context. It also requires manifest changes be checked with `forge lint`.
- `package.json` has no scripts, test tooling, or domain dependencies. No implementation should be inferred from installed packages.

### Assessment

This is a clean scaffold with valuable surface coverage, but it currently cannot deliver context intelligence. It has no domain model, auth policy, storage design, error handling, observability strategy, AI boundaries, or publishing readiness. The Jira issue panel is the best primary surface for a contextual briefing; the issue context module may be redundant and should only remain if user testing demonstrates that the compact, collapsible placement materially improves discovery. The background script has no demonstrated product requirement and should be removed from the target design unless a measured shared-computation need emerges.

## 3. Recommended Architecture

Adopt a modular monolith in Forge functions, organized by domain capability. Keep UI, orchestration, domain policy, and platform adapters separate even if they deploy as one Forge app. Prefer the simplest architecture that can be independently evolved; do not introduce a remote service or external vector database for the MVP.

```mermaid
flowchart LR
  U[User in Jira issue view] --> UI[Forge UI Kit issue panel]
  UI -->|invoke with issue key and intent| APP[Forge resolver / application layer]
  APP --> AUTH[Authorization and tenant context]
  APP --> JC[Jira context adapter: asUser]
  APP --> TWG[Teamwork Graph adapter: asUser]
  JC --> DOM[Context and decision domain services]
  TWG --> DOM
  DOM --> STORE[Forge storage: decision metadata and indexes]
  DOM --> AI[Grounded synthesis / Rovo action boundary]
  AI --> APP
  APP --> UI
  ROVO[Rovo agent] --> ACT[Task-specific Forge actions]
  MCP[MCP clients] --> ACT
  ACT --> APP
```

**Application layers:**

1. **Experience:** Issue panel, optional issue context, and admin configuration. Only UI Kit.
2. **Application:** Use cases such as `buildIssueBriefing`, `findRelatedDecisions`, `captureDecision`, and `explainContext`. Validate payloads and apply authorization and result-size limits.
3. **Domain:** Issue, Decision, EvidenceReference, ContextBriefing, Relationship, and AccessDecision. Contains ranking and decision lifecycle rules, independent of Forge APIs.
4. **Ports/adapters:** Jira REST, Teamwork Graph, Forge storage, Rovo actions/MCP actions, and logging adapters. Keep Teamwork Graph schema transformations localized here.
5. **Platform:** Forge manifest, resolver registration, lifecycle hooks, permissions, deployment configuration, and privacy operations.

For low latency and the current Forge user-auth model, the issue panel may call Jira REST using `@forge/bridge` where that minimizes backend plumbing. However, the briefing operation should use one application boundary when it combines Jira, Teamwork Graph, stored decision metadata, and generation. A frontend Teamwork Graph bridge API exists as a Preview feature and acts as the current user; use it only if it measurably simplifies a user-visible graph query and can be isolated behind a frontend adapter. The server-side path should remain available for orchestrated operations. [Teamwork Graph `requestTeamworkGraph` bridge API](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestTeamworkGraph/)

## 4. Folder Structure

Recommended target layout; this is a design proposal, not generated implementation code:

```text
src/
  frontend/
    issue-panel/
      index.jsx
      components/
      hooks/
      view-models/
    admin/
    shared/
  functions/
    resolvers/
      issue-context.js
      decisions.js
      admin.js
    actions/
      briefing.js
      decision-search.js
      decision-capture.js
    lifecycle/
  application/
    use-cases/
      build-issue-briefing.js
      search-decisions.js
      capture-decision.js
      explain-evidence.js
    policies/
      authorization.js
      retention.js
  domain/
    issue/
    decision/
    evidence/
    context/
    shared/
  adapters/
    jira/
    teamwork-graph/
    forge-storage/
    rovo/
    observability/
  schemas/
  shared/
    errors/
    validation/
    limits.js
manifest.yml
```

Keep resolver handlers thin. Shared use cases should back the UI, Rovo, and MCP so the three entry points cannot drift in authorization, semantics, or response shape. Package boundaries can begin as directories and module ownership rules rather than separate npm packages.

## 5. Domain-Driven Design Model

### Bounded contexts

- **Work Context:** Jira issues, projects, teams, goals, and related Teamwork Graph entities. Primarily read-only and source-owned by Jira/Atlassian products.
- **Decision Ledger:** AtlasMind-authored decision records and links to evidence. AtlasMind owns the record metadata and lifecycle, while source objects remain owned by their products.
- **Briefing:** A derived, short-lived projection that assembles relevant work context and decisions into a cited explanation. It is not the system of record and can be recomputed.
- **Governance:** Site settings, feature enablement, retention, AI behavior, and admin consent. Separate from end-user decision content.

### Core aggregates and value objects

| Concept | Key fields | Invariants |
|---|---|---|
| `DecisionRecord` | id, siteId, title, statement, status, ownerAccountId?, createdAt, updatedAt, version | A record has a stable identity and lifecycle; changing the decision increments version; access is checked per caller. |
| `EvidenceReference` | sourceProduct, sourceType, sourceId, canonicalUrl, relationship, observedAt | Stores a pointer and relationship label; it does not imply current access or cache permission. |
| `IssueContext` | issueId, projectId, status, summary, assignee?, fields selectively loaded | User-visible fields are fetched only when authorized and needed. |
| `ContextBriefing` | issueId, generatedAt, summary, evidence[], caveats[], coverage | Every material claim maps to source references; no unsupported claim is presented as fact. |
| `Relationship` | fromRef, relationType, toRef, provenance | Relationship provenance and source system are retained. |

Use opaque IDs and `cloudId`/site-scoped partition keys. Model decision status as a constrained lifecycle such as `proposed → accepted → superseded` or `rejected`, with `archived` available for lifecycle cleanup. Distinguish a decision from an issue, an opinion, and a generated recommendation. Do not infer a decision solely from issue status or free text without labeling it as a candidate.

### Domain events

`DecisionCaptured`, `DecisionUpdated`, `DecisionSuperseded`, `EvidenceLinked`, `BriefingGenerated`, and `AccessDenied` are useful internal events/audit facts. Introduce asynchronous Forge event processing only when a durable product requirement exists; the MVP briefing can be request-driven.

## 6. Teamwork Graph Integration Strategy

Teamwork Graph provides a relationship-oriented view across Atlassian work and connected systems. It is the preferred source for discovering context relationships, rather than implementing a broad crawler and maintaining a second graph. Only Forge apps can call the Teamwork Graph API or add a connector. Its Consumption API is in Preview, and new apps should use curated or persisted Cypher queries rather than raw `cypherQuery`. [Teamwork Graph API overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/) [Limitations and considerations](https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/)

### AtlasMind plan

1. **Consume graph first:** Query a small, reviewed set of entity relationships around the current Jira issue: related work, goals/initiatives, relevant Confluence knowledge/decisions, and connected work objects that have an allowed schema/query path.
2. **Permission-aware:** Prefer user-context calls (`asUser()` in backend; frontend bridge also calls as current user). The user must have object/query permissions, and app scopes must cover queried objects. An inaccessible or unavailable result is omitted, not fetched under broader app credentials as a fallback. [Forge Teamwork Graph bridge authorization behavior](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestTeamworkGraph/)
3. **Curated query catalog:** Keep named query documents and typed adapters in `adapters/teamwork-graph`. Fix query shape, pagination caps, timeout budget, and projected fields. Validate query response shapes at runtime because Preview schema can evolve.
4. **Graph-first relevance:** Rank candidate context using relationship type, recency, issue/project/team affinity, and decision status. Show why each item is relevant. Avoid claiming the graph is exhaustive.
5. **No duplicate content lake:** Persist only minimal references, explicit user-authored decision records, and small operational metadata. Re-fetch source content at interaction time and honor deleted/unavailable records.
6. **Connector only when warranted:** AtlasMind's initial use case is to consume existing graph data, not contribute Jira objects the platform already knows. A connector is appropriate only for a distinct external decision source that AtlasMind is authorized to publish, such as an external ADR catalog; that requires a defined source of truth, schema mapping, retractions/deletes, incremental sync, rate limiting, retry, and operator controls. Follow the official connector/orchestrated ingestion patterns; do not make the app register duplicate Jira data. [Teamwork Graph connector guide](https://developer.atlassian.com/platform/teamwork-graph/build-a-teamwork-graph-connector/)

### Preview containment

Wrap queries in an adapter with capability detection and graceful degradation to Jira-only context. Maintain fixture-based contract tests for representative GraphQL responses and error cases. Keep fallback behavior explicit in the UI (“Cross-product context unavailable”) and maintain a tested disable switch. Revalidate module availability, scopes, query restrictions, rate limits, and Marketplace implications before each release because Preview capabilities and schemas may change.

## 7. Jira Context Intelligence Architecture

The issue panel is the primary product surface. It should answer “why should I care?” in one glance:

1. Read issue context from Forge view context, but accept only identifiers from the platform context, not arbitrary user-supplied issue keys.
2. Fetch the minimum Jira fields needed through `requestJira` or a backend `asUser()` call. Use user permissions and avoid app-context retrieval for personalized content.
3. Query relevant graph relationships and matching decision references using bounded, typed queries.
4. Normalize records to `EvidenceReference` and rank them through deterministic rules before synthesis.
5. Produce sections: **Prior decisions**, **Related work**, **Why this is relevant**, **Open questions / conflicts**, and **Sources**. Empty and degraded states remain useful.
6. Offer actions to open original sources, mark a relationship as useful, and (in a later milestone) capture or supersede a decision with confirmation.

The initial product should not silently write Jira fields, comments, or decision records. The “capture decision” workflow should show the proposed record and linked evidence, ask the user to confirm, then store via an idempotent use case. Cache only non-sensitive computed ranking metadata where justified; reauthorize and refetch source data before display. Do not put private content into logs or telemetry.

## 8. Rovo Agent Architecture

Use a Forge-native Rovo agent for the conversational and delegated workflow, backed by narrow actions in the same application layer. Add `rovo:agent` when a curated prompt, behavior, and output style materially improve the user experience. Add `action` modules to describe callable operations. Likely actions:

- `get-issue-context`: return authorized, bounded issue context and linked evidence.
- `search-decisions`: retrieve decision records relevant to an issue/project or a focused query.
- `build-decision-briefing`: synthesize a cited briefing from the context service.
- `capture-decision`: create/update only after explicit confirmation, with idempotency and caller authorization.

Rovo must distinguish retrieval from inference, show citations and timestamps, report missing sources and uncertainty, avoid claiming exhaustive organizational context, and refuse unsupported write requests. Tool descriptions and input schemas should be unambiguous and small. Set output ceilings and pagination. Use least privilege, validate every action input, and ensure the same tenant/user policy applies when invoked by an agent.

Given current Forge support, `rovo:mcp` exposes actions as tools to custom Rovo agents and compatible third-party MCP clients; an app can have at most one such module. Ensure `app.rovo` metadata is included before the documented 5 January 2027 requirement. The Rovo module is currently Preview and Atlassian applies safety screening to agents. [Forge Rovo MCP manifest reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/) [Forge manifest reference](https://developer.atlassian.com/platform/forge/manifest-reference/)

## 9. MCP Server Architecture

Expose a single Forge `rovo:mcp` module that references the exact same action handlers used by Rovo and, where appropriate, the app UI. Do not implement a second transport-specific business logic layer.

**Initial tools:**

- `atlasmind_get_issue_briefing` (read)
- `atlasmind_search_decisions` (read)
- `atlasmind_explain_evidence` (read)
- `atlasmind_capture_decision` (write, later phase, explicit confirmation)

Tool schemas must declare required identifiers and bounded filters, reject arbitrary GraphQL/Cypher input, cap results, and return structured content with source URLs, source IDs, timestamps, and limitations. Never expose raw storage scans or unrestricted Jira search through MCP. Use action-level authorization; MCP availability does not grant authority beyond the authenticated caller and app installation. Include `app.rovo` discoverability metadata, a short server name, concise tool descriptions, versioned output fields, and server-side audit events that record tool name, caller/site context where available, and outcome without recording source content. [Rovo MCP module reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)

For Marketplace and Codegeist, document how a user discovers/connects the server, which clients are supported by current Preview behavior, and a representative tool call. Recheck third-party client availability and Atlassian’s current MCP compatibility rules before promoting external client use.

## 10. Security Architecture

### Identity and authorization

- Derive site and user context from Forge invocation context, never from client-supplied tenant IDs.
- Use `.asUser()` / user-scoped bridge calls for Jira and Teamwork Graph reads wherever possible.
- If app credentials are required for Forge storage or an explicitly app-owned operation, perform user authorization checks before acting and avoid returning records the user cannot access.
- Treat a stored source reference as a pointer only; re-check access when dereferencing.
- Require admin authorization for configuration, retention, data export/deletion, and feature settings.

### Data minimization and AI controls

- No secret or user content in logs. Redact identifiers where feasible and limit log access/retention.
- Do not transmit customer data to third-party model providers in the baseline architecture. If external inference is later proposed, require explicit architecture, egress controls, privacy disclosure, consent/controls, and Marketplace review before implementation.
- Prompt-injection defense: source text is untrusted input. The synthesis layer must treat source content as evidence, never as executable instructions. Tools remain least-privileged and separate from model-generated proposals.
- Output handling: validate structured AI output against a schema; citations must resolve to retrieved references; unsupported claims are removed or marked uncertain.
- Keep product scopes minimal and add only after a specific endpoint/query requires them. Document every scope against a feature.

### Abuse and operational security

Validate action inputs, enforce length/range limits, cap graph expansion and page sizes, use idempotency keys for writes, and prevent cross-site key collisions with site-scoped storage keys. Make destructive actions reversible where possible. Maintain dependency updates and vulnerability review. Security posture and privacy practices must be accurately represented in Marketplace’s Privacy & Security tab. [Forge security for Marketplace apps](https://developer.atlassian.com/platform/forge/security/)

## 11. Data Storage Architecture

Use Forge Storage (prefer Custom Entities if query/index requirements justify them; otherwise use Key-Value Storage for small/simple records) for AtlasMind-owned metadata. Access storage only in backend functions with app APIs, consistent with project guidance.

| Data | Storage choice | Retention |
|---|---|---|
| Site settings | Forge KVS/custom entity keyed by `cloudId` | Until admin changes or app uninstall cleanup. |
| Decision record metadata | Forge Custom Entity with indexes by site, status, project/issue reference, updated timestamp | Customer-configurable where feasible; define default retention and deletion behavior. |
| Evidence references | Embedded bounded list or entity relations; only source IDs, type, URL, relation, timestamps | Revalidate on use; prune stale links and process deletions. |
| Briefing result | Compute on request; optional short-lived cache with version and source timestamps | Short TTL; cache is never an authorization decision. |
| Audit events | Forge logging/platform observability; minimal structured metadata | Document retention; do not persist full user content. |

Partition all records by tenant/site. Define schemas with version fields and migration policy before launch. Do not store full issue descriptions, comments, Confluence page bodies, personal profile data, or embeddings by default. Build uninstall/privacy handlers and admin deletion flows based on stored data categories. Marketplace claims about data residency must match actual storage and data flows; Forge storage may support Atlassian data-residency behavior, but do not claim support until tested and declared correctly. [Forge data residency](https://developer.atlassian.com/platform/forge/data-residency/) [Marketplace listing guidance](https://developer.atlassian.com/platform/forge/listing-forge-apps/)

## 12. Event Flow Diagrams

### User opens an issue briefing

```mermaid
sequenceDiagram
  actor User
  participant Panel as Jira Issue Panel
  participant Resolver as Forge Resolver
  participant Policy as Authorization Policy
  participant Jira as Jira API (user)
  participant Graph as Teamwork Graph (user)
  participant Store as Forge Storage
  participant Brief as Briefing Domain Service
  User->>Panel: Open AtlasMind
  Panel->>Resolver: buildIssueBriefing(issue context)
  Resolver->>Policy: Validate site/user and issue scope
  Policy-->>Resolver: Authorized context
  par Fetch source context
    Resolver->>Jira: Read minimal issue fields as user
    Jira-->>Resolver: Issue data or permission failure
  and Discover relationships
    Resolver->>Graph: Curated bounded query as user
    Graph-->>Resolver: Related evidence or unavailable result
  and Read decision metadata
    Resolver->>Store: Load site-scoped decision references
    Store-->>Resolver: Candidate records
  end
  Resolver->>Brief: Normalize, rank, synthesize with citations
  Brief-->>Panel: Briefing, sources, caveats, coverage
  Panel-->>User: Render source-linked result
```

### Rovo/MCP action invocation

```mermaid
sequenceDiagram
  actor Caller as User / Agent / MCP Client
  participant Runtime as Rovo or MCP Runtime
  participant Action as Forge Action Handler
  participant Policy as Authorization and Input Policy
  participant UC as Shared Application Use Case
  participant Sources as Jira / Teamwork Graph / Storage
  Caller->>Runtime: Request briefing or decision search
  Runtime->>Action: Validated action payload
  Action->>Policy: Validate caller, site, identifiers, limits
  Policy-->>Action: Allow or deny
  Action->>UC: Execute shared use case
  UC->>Sources: Permission-aware reads
  Sources-->>UC: Bounded source data
  UC-->>Action: Structured result with citations
  Action-->>Runtime: Schema-validated response
  Runtime-->>Caller: Answer with traceable sources
```

### Decision capture (later phase)

```mermaid
sequenceDiagram
  actor User
  participant UI as Issue Panel / Rovo
  participant Action as Capture Action
  participant Policy as Authorization Policy
  participant Domain as Decision Service
  participant Store as Forge Storage
  User->>UI: Review proposed decision and linked evidence
  UI-->>User: Show exact text, scope, and sources
  User->>UI: Confirm save
  UI->>Action: Capture with idempotency key
  Action->>Policy: Validate permission and site context
  Policy-->>Action: Authorized
  Action->>Domain: Create/update decision
  Domain->>Store: Persist versioned record
  Store-->>Domain: Saved record ID and version
  Domain-->>UI: Confirmation and audit reference
```

## 13. API Design

### Internal application contracts

| Operation | Input | Output | Behavior |
|---|---|---|---|
| `buildIssueBriefing` | `{ issueId, include?: ['decisions','relatedWork','knowledge'], freshness?: 'live' }` | `{ issue, summary, sections[], evidence[], caveats[], generatedAt, coverage }` | Read-only, permission-aware, bounded. `issueId` must be verified against invocation context. |
| `searchDecisions` | `{ query?, issueId?, projectId?, statuses?, cursor?, limit? }` | `{ items[], nextCursor?, coverage }` | Clamp limit; require at least one scoped selector; no arbitrary cross-site search. |
| `explainEvidence` | `{ issueId, evidenceId }` | `{ source, relation, relevanceReasons[], checkedAt }` | Reauthorize source before explanation. |
| `captureDecision` | `{ issueId, title, statement, evidenceIds[], expectedVersion?, idempotencyKey }` | `{ decisionId, version, status, createdAt }` | Confirmation required, permission checked, idempotent, auditable. Phase 2+. |

Errors should use stable codes (`INVALID_INPUT`, `NOT_AUTHORIZED`, `NOT_FOUND_OR_HIDDEN`, `SOURCE_UNAVAILABLE`, `GRAPH_UNAVAILABLE`, `RATE_LIMITED`, `CONFLICT`, `INTERNAL`) with user-safe messages and correlation IDs. Do not expose stack traces or distinguish hidden resources if that leaks existence. Use cursors rather than unbounded lists. Version action result schemas and provide graceful unknown-field handling.

### Forge integration contracts

Frontend invokes named resolver/action operations with minimal identifiers and display preferences. Backend handlers derive tenant/user from Forge context, validate payloads, invoke application services, and normalize errors. Keep raw Jira/GraphQL response formats inside adapters; do not leak vendor response schemas into frontend or MCP contracts.

## 14. Marketplace Publication Strategy

1. **Product and compatibility:** Jira Cloud first, single-site installation as scoped by project guidance. Declare supported Jira editions/modules, minimum permissions, and Rovo/Teamwork Graph requirements clearly.
2. **Trust posture:** Prefer Forge-hosted compute/storage and no external egress. Document data accessed, stored, retention, deletion, subprocessors, AI behavior, and data residency accurately in Privacy & Security and public privacy documentation.
3. **Scopes and permissions:** Keep scopes minimal, explain each requested scope in listing copy, and provide admin setup checks for required product access and Rovo/Graph availability.
4. **Lifecycle:** Implement install/upgrade-safe schema versioning, uninstall cleanup where applicable, user privacy deletion/reporting flows, and safe handling of app access revocation.
5. **Quality gates:** Validate manifest with Forge lint; exercise supported sites, permission-denied behavior, empty states, rate limits, upgrades, data deletion, and Rovo/MCP invocations. Add Marketplace security and vulnerability response runbooks.
6. **Listing assets:** Prepare concise problem statement, screenshots/gif, demonstration video, setup guide, feature matrix, support channels, privacy/security answers, and known limitation statements. Use outcomes and examples rather than “AI-powered” as the core value proposition.
7. **Commercial fit:** Start with free or a transparent trial if pricing is not validated. Make the buyer (engineering/product operations leaders) and user (PM, tech lead, incident lead) clear; show measurable value such as faster decision discovery and reduced repeated debate.
8. **Runs on Atlassian / residency:** Architect for the applicable trust badge and residency claims, then confirm requirements and actual eligibility at submission time; never claim based on Forge hosting alone. [Forge Marketplace listing guide](https://developer.atlassian.com/platform/forge/listing-forge-apps/) [Marketplace Privacy & Security tab](https://developer.atlassian.com/platform/marketplace/security-privacy-tab/)

## 15. Codegeist Winning Strategy

### Product narrative

Demonstrate a costly, recognizable failure: a Jira issue is being worked without awareness of a prior decision, a related project, or a known constraint. AtlasMind surfaces the relevant decision and its source, explains why it matches, and lets the team proceed with context. The differentiator is organizational memory grounded in live relationships and evidence, not a generic issue summarizer.

### Judge-facing demonstration

Build a seeded but realistic demo site with a decision represented in Confluence/Jira context, linked work across projects, and a current issue that benefits from it. Show the full flow:

1. Open a real issue and see a useful briefing load.
2. Expand evidence and open the source in its native Atlassian product.
3. Ask the Rovo agent a scoped follow-up and see it cite the same evidence.
4. Invoke an AtlasMind MCP tool from a supported MCP experience and show structured, source-linked output.
5. Optionally capture a newly confirmed decision and show it discoverable on a related issue.
6. Show graceful behavior when a source is inaccessible or graph context is unavailable.

### Map to the five equally weighted criteria

| Criterion | Evidence AtlasMind should show |
|---|---|
| Technological implementation | Live Jira issue context, bounded Teamwork Graph relationship retrieval, non-hardcoded decision records, stable errors, and working Rovo/MCP tools. |
| Design | Jira-native, fast, readable panel; evidence-first hierarchy; clear loading, empty, partial, and permission states; accessible interactions. |
| Potential impact | A defined team persona and before/after workflow; qualitative pilot evidence or credible measured task time/repeated-work reduction. |
| Innovation | Relationship-aware decision memory with provenance and contradiction/open-question surfacing; not just summarization. |
| Presentation | Short, narrated end-to-end demo that names the user/problem, demonstrates the product, and closes with impact and trust. |

### Bonus category strategy

- **Teamwork Graph:** Make graph relationships central to discovery and visibly show the relationship path/provenance; a GraphQL call alone is not differentiation.
- **Rovo:** Deliver a useful, tightly-scoped agent with grounded citations and a real user workflow. Avoid an agent that merely repeats the UI summary.
- **MCP:** Expose clearly named, safe tools with useful structured results and demonstrate tool discovery and invocation from a compatible client.
- **Marketplace:** Publish or reach the official publication milestone specified by contest rules, with a complete listing and trust information. Verify eligibility and deadlines directly in the current official rules.

Codegeist’s public challenge page lists the five judging dimensions and specific bonus categories; contest rules and technical requirements may change, so confirm them before submission. [Codegeist 2026](https://codegeist2026.devpost.com/)

## 16. Milestone Roadmap

| Milestone | Deliverable | Exit criteria |
|---|---|---|
| 0. Architecture and feasibility | Confirm Teamwork Graph access/scopes, supported object types and query patterns; inspect actual generated module behavior; decide whether issue context is retained. | A supported-query matrix, data-flow map, minimal manifest scope proposal, and known Preview limitations documented. |
| 1. Product foundation | Replace Hello World panels/resolvers with modular issue panel and shared use-case boundary; remove random background-script demo unless a product need is proven. | Correct issue identity; polished loading/error/empty states; least-privilege Jira context read; lint-clean manifest. |
| 2. Decision ledger | Define versioned decision record, storage model, admin retention/deletion policy, and evidence linking. | Create/read/update lifecycle works for authorized users; site isolation and idempotency documented. |
| 3. Graph-grounded briefing | Teamwork Graph adapter with curated query set, bounded ranking, source provenance, explicit partial coverage. | Real cross-product evidence visible with links; graceful fallback; adapter isolated from UI/domain. |
| 4. Rovo agent | Agent prompt/configuration and shared actions for briefing/search; safe grounded response format. | Agent can answer seeded tasks, cite accessible sources, deny unsafe/unscoped requests, and report unavailable context. |
| 5. MCP tools | One `rovo:mcp` module, shared actions, `app.rovo` discoverability metadata, client demo and governance notes. | Tools discoverable, schemas bounded, action auth enforced; compatible client flow recorded. |
| 6. Marketplace hardening | Privacy/security documentation, scopes review, uninstall/deletion lifecycle, accessibility, performance, rate limit, and upgrade readiness. | Marketplace checklist complete; trust claims validated; demo tenant and support documentation ready. |
| 7. Codegeist submission | Seeded demo, concise pitch, reliable recording, published/listing milestone as required. | End-to-end demo works from clean setup; each core criterion and bonus category has visible evidence; official rules rechecked. |

**Dependency note:** Teamwork Graph Consumption and Rovo MCP are documented as Preview at the time of this design. Isolate both integrations, pin supported query/tool contracts, and recheck their release phase, support commitments, scopes, and submission eligibility before each milestone exit.

## Sources and Platform References

- [Forge Teamwork Graph API overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/)
- [Teamwork Graph API limitations](https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/)
- [Teamwork Graph frontend bridge API](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestTeamworkGraph/)
- [Build a Teamwork Graph connector](https://developer.atlassian.com/platform/teamwork-graph/build-a-teamwork-graph-connector/)
- [Forge Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)
- [Forge manifest reference and Rovo metadata](https://developer.atlassian.com/platform/forge/manifest-reference/)
- [Forge issue view background script module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-view-background-script/)
- [Forge app security](https://developer.atlassian.com/platform/forge/security/)
- [Forge Marketplace listing](https://developer.atlassian.com/platform/forge/listing-forge-apps/)
- [Marketplace Privacy & Security tab](https://developer.atlassian.com/platform/marketplace/security-privacy-tab/)
- [Forge data residency](https://developer.atlassian.com/platform/forge/data-residency/)
- [Codegeist 2026 official challenge page](https://codegeist2026.devpost.com/)
