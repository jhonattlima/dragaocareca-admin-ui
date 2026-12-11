# Independent Admin UI runtime

This runtime is owned by `dragaocareca-admin-ui` and does not consult or invoke
`dragaocareca-deploy`. It publishes an immutable image, starts a candidate on
the existing private Caddy network, smoke-tests it, and promotes it as the sole
`admin-web` alias after stopping the legacy container. Its smoke-test port is
loopback-only and defaults to `18084`, avoiding the site-v2 edge listener on
`18080`.
