# Cavalry Export

Cavalry Export is a web Studio for editing motion templates, arranging media on a timeline, and rendering videos. The Windows desktop app signs in to the same account and synchronizes cloud files with a local folder.

## Development

Use `Demarrer.cmd` or `npm run dev` to start the local web app. Run `npm test` for server tests, `npm run typecheck` for TypeScript, and `npm run build` for the production frontend. The current Windows installer is built with `npm run package:app`.

`node_modules/` is a local development install and is ignored by Git. It contains the frontend, desktop packaging, test, database, media-rendering, and native companion dependencies; it is not copied into the cloud desktop package. The local/self-hosted and browser-test workflows still use some server-side packages. Keep dependencies in sync with `package.json` using `npm install` rather than deleting individual folders from `node_modules`.

## Hermes

Cavalry exposes an authenticated MCP endpoint at `/api/hermes/mcp`. In **Account → Assistants**, create a revocable connection and add its configuration to an existing Hermes instance. Cavalry does not install or manage Hermes, its dashboard, a model, or a container engine. See [HERMES-MCP.md](HERMES-MCP.md).

## Documentation

- [Desktop app](desktop/README.md)
- [Cloud setup](CLOUD-SETUP.md)
- [Self-hosting](SELF-HOSTED.md)
- [Architecture](ARCHITECTURE.md)
