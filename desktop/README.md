# CavalryExport Desktop

The single desktop entrypoint is cloud-main.mjs. Build it with `npm run package:app`.

Desktop signs in to the cloud server and synchronizes files. Video rendering happens exclusively on the server. No local application server, renderer, native WebRTC binding or Hermes runtime is packaged.

See [DESKTOP.md](../DESKTOP.md) for packaging and upgrade compatibility, and [HERMES-MCP.md](../HERMES-MCP.md) for connecting an existing assistant.
