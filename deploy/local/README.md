# Cavalry Node — Docker / Linux

Requires Docker Engine and Docker Compose. This archive contains application source, never customer data. No cloud account, Control Plane, SSH access granted to Cavalry, or subscription is needed.

From this directory, create `.env` containing `AUTH_OWNER_EMAIL=you@example.com` and `CAVALRY_AUTH_URL=https://your-platform-domain`, then:

```sh
docker compose build
docker compose stop node
docker compose -f compose.yml -f bootstrap.yml run --rm --no-deps node
docker compose up -d
```

Open Studio and authorize the Node through your central platform account. Bootstrap creates no local login. Leave CAVALRY_AUTH_URL empty until the platform is available; access stays locked. Studio: http://127.0.0.1:47831. On a remote VPS use `ssh -L 47831:127.0.0.1:47831 user@your-server`, then open the same URL on your computer. The client owns and pays for this server directly.

Studio, projects, media, MCP and the Web Renderer run locally. PostgreSQL and files persist in named volumes. No Cavalry Desktop application is required.

For Hermes, create a scoped bot under Account → Assistants, then configure the HTTP MCP endpoint `http://127.0.0.1:47831/api/hermes/mcp` with its bearer token in your Hermes instance. Cavalry does not install Hermes. The registered HTTPS Node distribution in `deploy/node` includes the Cavalry updater, without a Hermes container.

Before upgrading, stop the Node and back up both persistent volumes (workspace including its encrypted vault/key, and postgres). The credentials volume is tmpfs and is regenerated at startup. Extract the new source separately, preserve this `.env`, keep the Compose project name `cavalry-local`, build then `docker compose up -d`. Never run `down -v`: it deletes client data. PostgreSQL major upgrades require their own migration. This source distribution uses a versioned PostgreSQL tag; centrally published releases continue to require image digests and signed manifests.

This installation has no automatic code updater. Install only releases distributed by your platform owner. An HTTPS public server with signed update enrollment remains an advanced option documented in SELF-HOSTED.md.
