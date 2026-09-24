# Batch

- Audience: clients producing repeated motion graphics, especially lower thirds.
- Job: one template + rows of data → separate named videos, never a montage.
- Mode: production page, existing Cavalry design tokens and shared controls.
- Flow: workspace → Batch → template → editable variants → preview → render → download.
- Sources: account-visible templates, manual entry, CSV, pasted spreadsheet cells.
- Layout: setup bar, wide table, preview inspector, separate render results.
- States: no template, import error, disconnected renderer, submitting, rendering, failed, ready.
- Reuse: LivePreview, authenticated direct-template renderer, ZIP, companion downloads.
- Scope: 50 variants / ten minutes per batch; MP4 without alpha; Google OAuth out of scope.
- Verification: user requested to perform tests; automated and visual execution left to them.

## Handoff

TypeScript and targeted lint passed. Tests, production build and visual review not run.
Runnable checks from the repository: `node-runtime/node.exe --test tests/batch-data.test.mjs tests/batch-routes.test.mjs tests/template-renders.test.mjs`.
Render requires a connected Desktop/Node with the updated backend. Existing account authentication,
same-origin checks and account-scoped template/export validation are reused; no schema or dependency changes.
Drafts remain in memory while navigating between Batch and Studio, not after a reload. Accepted jobs run
on the connected machine; keep that machine running. ZIP preserves variant names; direct downloads
retain the existing endpoint's naming behavior. Google sync and transparent exports are not implemented.
