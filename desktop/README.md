# Cavalry Export for Windows

The current desktop app is `cloud-main.mjs`. It signs in to the Cavalry account and synchronizes cloud files with a local folder. Build it with `npm run package:app`.

The older local Node companion is available through `npm run package:desktop`. It serves Studio and rendering on the user's computer. Neither companion installs, starts, or manages Hermes.

To connect an existing Hermes instance, open **Account → Assistants**, create a connection, and copy its URL and bearer token into Hermes MCP settings. The token can be revoked from the same page. See [HERMES-MCP.md](../HERMES-MCP.md).
