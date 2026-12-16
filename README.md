# AtlasMind

**AtlasMind turns any Jira issue into a five-second executive verdict.** It reads the context around an issue — its Teamwork Graph relationships, schedule, and decision history — and shows an instant Executive Brief, a written Executive Narrative, and one prioritized, evidence-backed recommendation.

> Built for the **Codegeist** hackathon. Bonus category entry: **Best Teamwork Graph Integration**.

**▶️ [Install AtlasMind on your Jira site](https://developer.atlassian.com/console/install/c69b6992-d9cd-4fe7-b7b0-b7cac0b934ea?signature=AYABePBlaMzdhek%2Fi4l5Mgb7cp4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB5kZ3H78kTshKh3nnGYxVSAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIJWsx3287YfF%2FdSEgIBEIA7PBG0bGHHZREwpx%2B1zEfyJr7oeMVBd0yHaukD92HcOOJXGc2Hed%2BZgM344%2Bmq5B5ZUxlb0OosQtBUq34AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEW%2FMtI4mBfok9sJ4Qqs8%2BPAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMbCto1CWkJGXcNeakAgEQgDvZepmsEvn4kX39%2BuWVVsB8RYVm1Sq%2BCK1CYjaPjHIBGB0LIYes8SLb6O77Na7AMeSy1LbjRatyRTsEPgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaDSzGCvRoYOfAij2FwkTMsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtcgxI1XTgRJm%2BtOICARCAO%2BA4xrIfekf2HM9y45XgvNo5uk%2Fkj%2BiY4shPZgD33TXQ%2FR99zD4V1aVZuKBiEeE2tgvJMkevTjOXzaZIAgAAAAAMAAAQAAAAAAAAAAAAAAAAABXV5xyB5i%2Fpr%2BV%2BASBpCnT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADILe8tafVtpREResx54iibH%2FVKm1TAQkVWyzjgLzy%2BFObuJvbnc%2FITtk7kHI5lYdzSsN8qeW86Q4k%2BSBDtj1%2BAEkpM%3D&product=jira)** — Jira site administrators only.

---

## 📌 Quick links

| Resource | Link |
| --- | --- |
| **Source code (GitHub)** | [github.com/Niiizzy/AtlasMind](https://github.com/Niiizzy/AtlasMind) |
| **Install AtlasMind (live)** | [Installation link](https://developer.atlassian.com/console/install/c69b6992-d9cd-4fe7-b7b0-b7cac0b934ea?signature=AYABePBlaMzdhek%2Fi4l5Mgb7cp4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB5kZ3H78kTshKh3nnGYxVSAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIJWsx3287YfF%2FdSEgIBEIA7PBG0bGHHZREwpx%2B1zEfyJr7oeMVBd0yHaukD92HcOOJXGc2Hed%2BZgM344%2Bmq5B5ZUxlb0OosQtBUq34AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEW%2FMtI4mBfok9sJ4Qqs8%2BPAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMbCto1CWkJGXcNeakAgEQgDvZepmsEvn4kX39%2BuWVVsB8RYVm1Sq%2BCK1CYjaPjHIBGB0LIYes8SLb6O77Na7AMeSy1LbjRatyRTsEPgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaDSzGCvRoYOfAij2FwkTMsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtcgxI1XTgRJm%2BtOICARCAO%2BA4xrIfekf2HM9y45XgvNo5uk%2Fkj%2BiY4shPZgD33TXQ%2FR99zD4V1aVZuKBiEeE2tgvJMkevTjOXzaZIAgAAAAAMAAAQAAAAAAAAAAAAAAAAABXV5xyB5i%2Fpr%2BV%2BASBpCnT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADILe8tafVtpREResx54iibH%2FVKm1TAQkVWyzjgLzy%2BFObuJvbnc%2FITtk7kHI5lYdzSsN8qeW86Q4k%2BSBDtj1%2BAEkpM%3D&product=jira) |
| Codegeist submission README | [README-CODEGEIST.md](README-CODEGEIST.md) |
| Architecture diagram | [architecture-diagram.md](architecture-diagram.md) |
| Demo scenarios | [demo-scenarios.md](demo-scenarios.md) |
| Screenshot plan | [SCREENSHOTS.md](SCREENSHOTS.md) |
| Demo video script (5 min) | [VIDEO-SCRIPT.md](VIDEO-SCRIPT.md) |
| Jira demo data setup | [JIRA-DEMO-DATA.md](JIRA-DEMO-DATA.md) |
| Submission text | [SUBMISSION-TEXT.md](SUBMISSION-TEXT.md) |

---

## ✨ What it does

Open any Jira issue and the **AtlasMind Issue Intelligence** panel gives you:

- **Executive Brief** — Project Health (HIGH/MEDIUM/LOW RISK), dependency count, decision count, Schedule Status (ON TRACK / AT RISK / NO DUE DATE), and the single Recommended Next Action.
- **Executive Narrative** — a 2–4 sentence plain-language story of what's going on, written by the **Forge LLM** from facts AtlasMind already computed (deterministic fallback always available).
- **Risks & Recommendations** — prioritized, evidence-backed next actions.
- **Related Work** — dependencies surfaced from the **Teamwork Graph** (including ones Jira alone can't see).
- **Historical Decisions** — organizational memory, with an in-app capture flow.

The flagship insight: a ticket that *looks* healthy is escalated to **HIGH RISK** because the Teamwork Graph reveals it is blocked.

---

## 🚀 Install AtlasMind (for Jira administrators)

This is the fastest way to try AtlasMind. You need to be a **site administrator** on a Jira Cloud site.

### 1. Open the installation link

**▶️ [Install AtlasMind](https://developer.atlassian.com/console/install/c69b6992-d9cd-4fe7-b7b0-b7cac0b934ea?signature=AYABePBlaMzdhek%2Fi4l5Mgb7cp4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB5kZ3H78kTshKh3nnGYxVSAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIJWsx3287YfF%2FdSEgIBEIA7PBG0bGHHZREwpx%2B1zEfyJr7oeMVBd0yHaukD92HcOOJXGc2Hed%2BZgM344%2Bmq5B5ZUxlb0OosQtBUq34AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEW%2FMtI4mBfok9sJ4Qqs8%2BPAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMbCto1CWkJGXcNeakAgEQgDvZepmsEvn4kX39%2BuWVVsB8RYVm1Sq%2BCK1CYjaPjHIBGB0LIYes8SLb6O77Na7AMeSy1LbjRatyRTsEPgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaDSzGCvRoYOfAij2FwkTMsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtcgxI1XTgRJm%2BtOICARCAO%2BA4xrIfekf2HM9y45XgvNo5uk%2Fkj%2BiY4shPZgD33TXQ%2FR99zD4V1aVZuKBiEeE2tgvJMkevTjOXzaZIAgAAAAAMAAAQAAAAAAAAAAAAAAAAABXV5xyB5i%2Fpr%2BV%2BASBpCnT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADILe8tafVtpREResx54iibH%2FVKm1TAQkVWyzjgLzy%2BFObuJvbnc%2FITtk7kHI5lYdzSsN8qeW86Q4k%2BSBDtj1%2BAEkpM%3D&product=jira)**

If the Markdown link is truncated by your browser, copy the full URL:

```
https://developer.atlassian.com/console/install/c69b6992-d9cd-4fe7-b7b0-b7cac0b934ea?signature=AYABePBlaMzdhek%2Fi4l5Mgb7cp4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB5kZ3H78kTshKh3nnGYxVSAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIJWsx3287YfF%2FdSEgIBEIA7PBG0bGHHZREwpx%2B1zEfyJr7oeMVBd0yHaukD92HcOOJXGc2Hed%2BZgM344%2Bmq5B5ZUxlb0OosQtBUq34AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEW%2FMtI4mBfok9sJ4Qqs8%2BPAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMbCto1CWkJGXcNeakAgEQgDvZepmsEvn4kX39%2BuWVVsB8RYVm1Sq%2BCK1CYjaPjHIBGB0LIYes8SLb6O77Na7AMeSy1LbjRatyRTsEPgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaDSzGCvRoYOfAij2FwkTMsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtcgxI1XTgRJm%2BtOICARCAO%2BA4xrIfekf2HM9y45XgvNo5uk%2Fkj%2BiY4shPZgD33TXQ%2FR99zD4V1aVZuKBiEeE2tgvJMkevTjOXzaZIAgAAAAAMAAAQAAAAAAAAAAAAAAAAABXV5xyB5i%2Fpr%2BV%2BASBpCnT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADILe8tafVtpREResx54iibH%2FVKm1TAQkVWyzjgLzy%2BFObuJvbnc%2FITtk7kHI5lYdzSsN8qeW86Q4k%2BSBDtj1%2BAEkpM%3D&product=jira
```

### 2. Install and approve

1. Sign in to your Jira Cloud site as a **site administrator**.
2. Open the installation link above.
3. Select the Jira site to install AtlasMind onto.
4. Review and approve the requested permissions:
   - Read Jira work
   - App storage
   - Read Teamwork Graph
5. When prompted, **approve the major-version upgrade**. AtlasMind uses the Forge LLM module, so Jira requires an administrator to approve the new version: **Jira Settings → Apps → Manage apps → AtlasMind → Approve**.

### 3. Grant the Teamwork Graph scope

An **org admin** must grant the Teamwork Graph scope:

**admin.atlassian.com → your organization → Products → Integrations → AtlasMind**

> Without this scope, AtlasMind still works using Jira data alone, but graph-based intelligence (including graph-only dependencies) is reduced and coverage is reported honestly as partial.

### 4. Open a Jira issue

Open any issue and look for the **AtlasMind Issue Intelligence** panel on the right-hand side.

---

## ✅ Verify the install

| Check | What it confirms |
| --- | --- |
| An issue shows **LOW RISK / ON TRACK** | Jira context is being read correctly. |
| A dependency appears in **Related Work** | Teamwork Graph is connected. |
| An **Executive Narrative** is shown | The Forge LLM (or the deterministic fallback) is active. |

For a full end-to-end check, set up the four demo issues in [JIRA-DEMO-DATA.md](JIRA-DEMO-DATA.md).

---

## 🎬 Demo scenarios

| Scenario | Issue | Expected Health | Key signal |
| --- | --- | --- | --- |
| 1. Healthy Work | `ATM-101` | **LOW RISK** | ON TRACK schedule |
| 2. Requirements Gap | `ATM-102` | **MEDIUM RISK** | Requirements Ambiguity |
| 3. Blocked Dependency | `ATM-103` | **HIGH RISK** | Blocked Dependency (via Teamwork Graph) |
| 4. Schedule Risk | `ATM-104` | **HIGH RISK** | Overdue / AT RISK |

Full expected outputs per scenario: [demo-scenarios.md](demo-scenarios.md)

---

## 🧱 Architecture

```
Jira Issue
    ↓
Jira Repository (Jira REST, asUser)
    ↓
Teamwork Graph Repository (GraphQL, 5 relationship kinds)
    ↓
Risk Intelligence → Schedule Intelligence → Recommendation Intelligence
    ↓
Executive Brief (deterministic)
    ↓
Executive Narrative Service
        ├─ Forge LLM Provider  (@forge/llm, model: claude)
        └─ Deterministic Provider  (always-on fallback)
    ↓
AtlasMind UI (Forge UI Kit, presentation-only)
```

**Strict one-way flow:** UI → Resolver → Use Case → Domain → Repository. Business logic never leaks into the UI.

Full detail: [architecture-diagram.md](architecture-diagram.md)

---

## 🛠️ For developers — run and deploy from source

### Prerequisites

- [Node.js 24+](https://nodejs.org/)
- [Forge CLI](https://developer.atlassian.com/platform/forge/): `npm install -g @forge/cli`
- A Jira Cloud site where you are an administrator.

### 1. Install dependencies

```bash
npm install
```

### 2. Log in to Forge

```bash
forge login
```

### 3. Deploy

The `manifest.yml` contains the app ID (`ari:cloud:ecosystem::app/c69b6992-d9cd-4fe7-b7b0-b7cac0b934ea`). To deploy to your own site, either reuse it or register a fresh app:

```bash
# Optional: register a fresh app ID for your own use
forge register

# Deploy
forge deploy
```

### 4. Install on your Jira site

```bash
forge install
```

Choose **Jira** and enter your site URL (e.g. `your-site.atlassian.net`), then approve the major-version upgrade as described in the install section above.

### 5. Run the tests

```bash
npm test
```

177 tests pass. The intelligence is deterministic and fully covered.

---

## 🛠️ Built with

- **Atlassian Forge** (Node.js 24 runtime, 256 MB, arm64)
- **Jira REST API** via `@forge/api` (`asUser`)
- **Teamwork Graph** — GraphQL, 5 relationship kinds
- **Forge LLM** (`@forge/llm`, model: `claude`) — writes the Executive Narrative
- **Forge storage** — versioned decision records and associations
- **Forge UI Kit** (`@forge/react`) — presentation-only UI
- **Node.js** test runner — 177 tests

---

## 🤝 AI usage

The Forge LLM writes the **Executive Narrative** only — from pre-computed, verifiable facts. It adds language, never analysis. A deterministic fallback guarantees the panel always renders. All risk, schedule, and recommendation intelligence is deterministic and explainable.

---

## 📄 License

For Codegeist submission.
