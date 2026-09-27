# Cavalry Export

Cavalry Export is a web Studio for editing motion templates, arranging media and rendering videos. A single cloud server stores projects and media and performs final video rendering. **CavalryExport Desktop** synchronizes cloud files with a local Windows folder; it never renders video locally.

## Development and validation

Use `Demarrer.cmd` or `npm run dev` for local development. `npm start` starts the server after a production build. Node.js 22 is the runtime.

- `npm run lint`
- `npm run typecheck`
- `npm run format:check`
- `npm test`
- `npm run test:browser`
- `npm run build`
- `npm audit`

Build the Windows client with `npm run package:app`. Server dependencies are not copied into its application package. package.json and package-lock.json define dependencies; node_modules is an ignored local installation.

Hermes is external. Create a scoped, revocable connection in **Account → Assistants**, then configure its MCP endpoint in your Hermes instance. Cavalry does not install or manage Hermes.

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Cloud setup](CLOUD-SETUP.md)
- [Desktop app](DESKTOP.md)
- [Desktop sign-in](CENTRAL-LOGIN.md)
- [Hermes MCP](HERMES-MCP.md)
- [Migration and data preservation](CLOUD-MIGRATION.md)
