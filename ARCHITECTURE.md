# Architecture

The React frontend in `src/` serves the workspace, Studio, account settings, and cloud file browser. The HTTP server in `server/index.mjs` owns authentication, projects, exports, and the MCP endpoint. `shared/` contains project commands used by both the editor and server.

In cloud mode, projects and media are stored on the server and rendered there. `desktop/cloud-main.mjs` is the distributed Windows companion; it signs in and synchronizes cloud files locally. The older local Node companion starts `server/desktop.mjs` for local storage and rendering. Both use account-scoped data and authenticated API routes.

Hermes is external. Account → Assistants creates a scoped, revocable bearer token for `/api/hermes/mcp`; `server/studio-bots.mjs` provides the tools. There is no Hermes installer, dashboard, gateway process, or container in the application.

The optional self-hosted Node uses `deploy/node/compose.yml` for Cavalry, PostgreSQL, the proxy, and updater. Hermes is not part of that Compose stack. A self-hosted user can connect their own Hermes through the same MCP API.

For setup and validation, see [CLOUD-SETUP.md](CLOUD-SETUP.md), [SELF-HOSTED.md](SELF-HOSTED.md), and [HERMES-MCP.md](HERMES-MCP.md).
