# CavalryExport Desktop sign-in

The browser handles the platform password and TOTP. Desktop opens a request with a short-lived verification code; the user explicitly confirms the matching code on the server.

The handoff requires both the application's private verifier and a one-time browser callback. Callback addresses are restricted to HTTP loopback origins, and the cavalry-desktop protocol additionally validates the handoff and state. The server exchanges the desktop grant for an authenticated application session.

Approval is account-scoped, rate-limited and expires after five minutes. Replayed or denied codes, foreign origins and forged callbacks are rejected. The application does not collect the user's platform password.

The /api/node-login endpoint prefix and node_login URL parameter remain historical protocol identifiers used by installed Desktop versions. They do not start or authorize a self-hosted Node. New authorization requests require the desktop flow; the old local browser token endpoint has been removed.

Configure CAVALRY_AUTH_URL for packaging. Production origins require HTTPS; HTTP localhost is reserved for development. See [DESKTOP.md](DESKTOP.md).
