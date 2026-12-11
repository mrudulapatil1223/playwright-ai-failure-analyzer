# TestInsight AI

[![CI status](https://github.com/mrudulapatil1223/playwright-ai-failure-analyzer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mrudulapatil1223/playwright-ai-failure-analyzer/actions/workflows/ci.yml)

TestInsight AI records Playwright execution evidence, classifies failures, and compares results across runs. It helps engineers decide what to investigate after a failure. Playwright supplies the original status, and every attempt retains that status even when an AI diagnosis proposes a different category.

[Sample execution report](docs/sample-execution.md).

## Getting started

Use Node.js 22.18 or later, npm, and Git. CI uses Node 24. The project uses the [Node SQLite module](https://nodejs.org/api/sqlite.html) and creates its database on demand.

```sh
npm ci
npm run setup
npm test
npm run test:demo-failures
npm run analyze:offline
```

The intentional suite reports 12 expected Playwright failures. The wrapper succeeds when all categories and report files match expectations. Run the offline analysis command immediately after the demonstration to regenerate its reports, or pass a run ID explicitly.

On PowerShell systems that restrict script execution, use `npm.cmd` in place of `npm`. Linux hosts that need browser OS dependencies can run `npx playwright install --with-deps chromium`.

Start `npm run app:start` and `npm run dashboard:start` in separate terminals. Open the demo app at `http://127.0.0.1:4100` and execution analytics at `http://127.0.0.1:4173`. Use the demo login `demo@example.test` with password `playwright-demo`. Stop these servers before running tests because Playwright starts and manages its own instances.

## Commands

| Command                               | Purpose                                                                                       |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run setup`                       | Install the Chromium build required by Playwright.                                            |
| `npm run app:start`                   | Serve the demo app, REST endpoints, and analytics API.                                        |
| `npm run dashboard:start`             | Serve the React dashboard with an API proxy to Express.                                       |
| `npm test`                            | Run the analyzer, API, UI, and dashboard projects.                                            |
| `npm run test:smoke`                  | Run tests tagged `@smoke`.                                                                    |
| `npm run test:analyzer`               | Run classifier, storage, privacy, and mocked provider tests.                                  |
| `npm run test:demo-failures`          | Verify that each intentional Playwright scenario fails with its expected rule-based category. |
| `npm run analyze:offline -- [run-id]` | Apply offline diagnosis to failed attempts and regenerate reports.                            |
| `npm run analyze:ai -- [run-id]`      | Use the configured OpenAI or Ollama provider and regenerate reports.                          |
| `npm run report -- [run-id]`          | Regenerate both reports in HTML and Excel. The default is the latest run.                     |
| `npm run lint` / `npm run typecheck`  | Check source quality and strict TypeScript validation.                                        |
| `npm run build`                      | Build the React dashboard into `dashboard/dist/`.                                            |

Runtime data is under `artifacts/`. Each run produces `execution.html`, `execution.xlsx`, `analysis.html`, and `analysis.xlsx` in `artifacts/reports/<run-id>/`. The execution report has three summary cards and displays execution time in IST. Keep the report and evidence directories in place for screenshot and trace links to work.

## Architecture

```mermaid
flowchart LR
    A[Playwright tests] --> B[Evidence fixtures and reporter]
    B --> C[Redaction and deterministic rules]
    C --> D[(SQLite execution history)]
    C --> E[Offline or configured AI provider]
    E --> F[Zod validation and fallback]
    F --> D
    D --> G[HTML and Excel reports]
    D --> H[Express analytics API]
    H --> I[React dashboard]
```

```mermaid
sequenceDiagram
    participant P as Playwright
    participant R as Reporter
    participant S as SQLite
    participant A as Analyzer
    P->>R: onTestEnd with original attempt outcome
    R->>R: Normalize evidence, classify and fingerprint
    P->>R: onEnd with overall outcome and duration
    R->>S: Record run and immutable attempt statuses
    R->>A: Diagnose failed attempts from sanitized evidence
    A-->>R: Validated result or offline fallback
    R->>S: Store diagnosis by attempt and provider profile
    R->>R: Generate the execution and analysis exports
```

The [Playwright reporter lifecycle](https://playwright.dev/docs/api/class-reporter) provides the finished attempt in `onTestEnd` and the run result in `onEnd`. Deterministic classification uses ordered error signatures, HTTP status codes, and failure metadata. SQLite keeps one record per run, test, and retry. Fingerprints combine stable test identity, normalized errors, relevant stack information, and network status. Recurrence counts distinct runs. A potential flake requires three distinct normal runs, at least one with a pass and two with a failure. Demo runs are excluded from that indicator. Dashboard pass and failure rates use final completed attempts. Evidence and category views include retries.

## Provider configuration

Copy `.env.example` to `.env` when overriding defaults.

| Provider | Configuration                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Offline  | `AI_PROVIDER=offline` (default). Runs rule-based analysis without credentials.                                                                   |
| OpenAI   | `AI_PROVIDER=openai`, `OPENAI_API_KEY`, and `OPENAI_MODEL` with Structured Outputs support. API billing is separate from a ChatGPT subscription. |
| Ollama   | `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL`, and `OLLAMA_MODEL`. Start the Ollama service and pull the model first.                                  |

Each request has a configurable `AI_TIMEOUT_MS` and up to two retries for transient conditions. Long rate-limit waits, invalid output, timeouts, and missing configuration can trigger an offline fallback with a reason. Reports identify the provider and distinguish the deterministic category from the proposed diagnosis. Confidence is an estimate. Review evidence and recommendations before making changes. Model output is inert text.

The default Playwright suite and GitHub Actions use offline analysis. Analyzer tests use mocked OpenAI and Ollama responses, so those results require no API key or paid service.

For an explicitly authorized live OpenAI run, put the key in your ignored local `.env` as `OPENAI_API_KEY`, set `OPENAI_MODEL`, and choose `AI_PROVIDER=openai`. Run `npm run analyze:ai -- <run-id>` against a synthetic failure run. A report marked offline fallback provides no live verification.

If you add a manual live GitHub Actions job, create a repository secret named `OPENAI_API_KEY` under **Settings → Secrets and variables → Actions → Secrets** and a repository variable named `OPENAI_MODEL` under **Variables**. Pass the secret through the live step's environment as `OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}` and gate the step on explicit authorization and a configured key. The current CI workflow runs offline and does not consume this secret.

## Verified demonstration

On December 1, 2026, all 49 normal tests passed. The intentional suite recorded 12 expected failures, and the wrapper verified their categories and all four report files. Offline analysis regenerated those reports with the OpenAI key unset. The [verification record](docs/verification.md) includes the commands, run IDs, and results.

| Tests                                                                 | Observed deterministic category |
| --------------------------------------------------------------------- | ------------------------------- |
| D01 changed locator, D02 missing element                              | Locator failure                 |
| D03 incorrect assertion                                               | Assertion failure               |
| D04 HTTP 401, D05 HTTP 403                                            | Authentication failure          |
| D06 HTTP 404, D07 HTTP 429, D08 HTTP 500, D12 invalid response schema | API failure                     |
| D09 navigation deadline                                               | Navigation failure              |
| D10 slow response                                                     | Timeout                         |
| D11 browser request interruption                                      | Network failure                 |

Analyzer tests exercised malformed provider output, provider unavailability, timeouts, a missing API key, rate-limit retry, offline fallback, deduplication, redaction, and historical recurrence. The OpenAI and Ollama transports used mocks for these tests. Live AI provider calls were not tested.

The dashboard screenshots show the recorded normal run and an offline diagnosis from the intentional suite.

![Execution analytics showing the 49 passing tests](docs/dashboard.png)

![Dashboard showing an offline locator diagnosis for an intentional failure](docs/dashboard-failure.png)

## Privacy and operational limits

The collector retains bounded browser error and warning messages, failed requests, and HTTP error status metadata. It removes URL paths and queries and collects neither headers nor request or response bodies. The redactor masks supported credential patterns in text. AI receives sanitized text and network metadata. Screenshots and full traces remain local by default. Raw Playwright artifacts can still include rendered information, network details, and credentials. Capture them only with disposable demo data, restrict access to the artifact directory, and review artifacts before sharing them.

The Express server listens on loopback. Authentication and user storage are for demonstrations and reset with the server. SQLite history is local and CI uses the offline provider. The dashboard build contains the frontend and needs the Express API at the same origin when served outside the Vite development server. The analytics API and exports are intended for trusted local use. Redaction is pattern-based. Review evidence before sharing it or sending it to a configured provider. Timeouts and underlying application defects may have similar symptoms. Engineers should verify the proposed cause using application logs and a repeatable reproduction.

Future improvements include retention controls, shared deployments with access controls, and richer evidence correlation across service logs.

### Author & Copyright

Developed by Mrudula Patil.

GitHub: [https://github.com/mrudulapatil1223](https://github.com/mrudulapatil1223)

Copyright © 2026 Mrudula Patil. All rights reserved.

This project is developed as a professional portfolio to demonstrate software quality engineering, automation testing and AI testing skills, as applicable to the project.

Unauthorized reproduction, redistribution or commercial use is prohibited, except as permitted by applicable law or GitHub's Terms of Service.
