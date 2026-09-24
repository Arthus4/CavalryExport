# Desktop distributions

The current Windows app is built with `npm run package:app` from `desktop/cloud-main.mjs`. It signs in to a Cavalry account and synchronizes cloud files with a folder chosen by the user. It does not run a local Studio server, rendering browser, or assistant runtime.

The older local Node distribution can be built with `npm run package:desktop`. Its Node server uses the same authenticated project and MCP APIs as the hosted Studio. It keeps local project data, media, and render output in the user's workspace. The Linux local Node setup is described in [deploy/local/README.md](deploy/local/README.md).

Hermes connects through `/api/hermes/mcp` using a token created in **Account → Assistants**. Cavalry does not install Hermes or manage its model and messaging. See [HERMES-MCP.md](HERMES-MCP.md).
