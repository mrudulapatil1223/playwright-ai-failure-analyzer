# Sample TestInsight AI execution

The following results came from a clean checkout of `b113d42` on 11 December 2026 using Chromium and the offline analyzer.

| Command | Observed result |
| --- | --- |
| `npm run test:analyzer` | 25 passed |
| `npm test` | 49 passed |
| `npm run test:demo-failures` | The wrapper verified all 12 expected failures and their classifications. |
| `npm run analyze:offline` | Offline analysis completed for all 12 deliberate failures. |

The execution and analysis reporters produced HTML and Excel files. This summary omits raw traces, screenshots, local paths and application payloads.
