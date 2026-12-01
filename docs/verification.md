# Publication verification

Verified December 1, 2026, on Windows with Node.js 26.14.0, npm 11.21.3, and Playwright 1.65.1. The verification used a fresh local SQLite database, `AI_PROVIDER=offline`, and no OpenAI API key.

| Command | Observed result |
| --- | --- |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| `npm run build` | Passed. Rollup emitted two warnings about annotation comments in Zod. |
| `npm test` | Exit 0. All 49 normal tests passed across the analyzer, API, Chromium UI, and dashboard projects. |
| `npm run test:demo-failures` | Wrapper exit 0. Playwright exited 1 with 12 expected failures. The wrapper verified every category and the presence of all four reports. |
| `npm run analyze:offline -- aa949b53-93c7-4ca6-b673-283c86ba2b4a` | Exit 0. All 12 diagnosis lines showed `offline`, and the command regenerated the HTML and Excel reports. |

The [execution dashboard](dashboard.png) shows normal run `350165e4-cd6d-41fa-9e84-606e7219aff5`. The [failure detail](dashboard-failure.png) shows the offline locator diagnosis for D01 in demonstration run `aa949b53-93c7-4ca6-b673-283c86ba2b4a`. These screenshots use synthetic demo activity. Raw logs, reports, traces, and databases stay local.

The analyzer suite covered OpenAI and Ollama with mocked responses. Live provider calls were unverified in this run.
