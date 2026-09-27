# Architecture

Cavalry has one server, the cloud server, and one Windows client, CavalryExport Desktop. The server owns authentication, project documents, media, rendering and MCP. Desktop synchronizes files and opens the web Studio; it contains no application server, FFmpeg, rendering browser or WebRTC host.

## Code map

- `src/main.tsx`: public landing page at / and workspace at /?app=1.
- `src/api.ts`: JSON requests, API errors and session-expiration notifications.
- `src/editor/projectStore.ts`: server project persistence, media uploads and revision tracking. Browser project databases are no longer written or deleted.
- `src/editor/Montages.tsx`: project lifecycle; `src/studio/Editor.tsx`: editing; `src/mobile/MobileEditor.tsx`: mobile controls.
- `src/templates/Catalog.tsx`: template context; `src/templates/ExportDialog.tsx` and `src/batch/BatchPage.tsx`: server export requests.
- `server/index.mjs`: cloud HTTP entrypoint; `server/projects.mjs`: project, media and render operations.
- `server/account-projects.mjs`: existing account-scoped JSON documents and revisions.
- `server/database.mjs`, `server/migrations/`: PGlite metadata in DATA_DIR/cloud-database. Existing schemas and stored data are preserved.
- `server/renderer.mjs`, `server/montage-export.mjs`, `server/template-renders.mjs`: server-only rendering.
- `server/cloud-sync.mjs`, `desktop/cloud-sync.mjs`: authenticated synchronization, resumable uploads and integrity checks.
- `desktop/cloud-main.mjs`: CavalryExport Desktop shell; `desktop/updates.mjs`: validated application updates.
- `server/http.mjs`: shared HTTP validation. Each endpoint retains its authentication and origin requirements.
- `shared/`: project composition and Studio command logic shared with MCP.
- `src/design-system.css`, `src/ui.css`: shared visual tokens and primitives.

The browser produces the interactive preview. Final video encoding runs on the server, including when Desktop is closed. A single server process owns its persistent volume and render queue.

The old local companion, self-hosted Node, control plane and their installers have been removed. The Node.js runtime remains a development/server dependency. Historical Desktop protocol names and private storage paths are retained where needed to preserve installed clients and account state. The old service worker URL only retires existing local routing; it never forwards requests.

Hermes remains external and connects through scoped, revocable credentials at /api/hermes/mcp. See [HERMES-MCP.md](HERMES-MCP.md), [CLOUD-SETUP.md](CLOUD-SETUP.md) and [DESKTOP.md](DESKTOP.md).
