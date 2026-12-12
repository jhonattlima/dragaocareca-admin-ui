# Independent Admin UI runtime

This runtime is owned by `dragaocareca-admin-ui` and does not consult or invoke
`dragaocareca-deploy`. It publishes immutable images, runs blue and green UI
containers behind an app-owned Nginx gateway, smoke-tests candidates, and
switches the gateway to the healthy color. The containers use only the
`dragaocareca_admin_ui_edge` network; they do not join the shared network used
by the API, bot, and public site. The shared Caddy edge joins this one network
to serve `admin.dragaocareca.com` through the stable `admin-ui` alias.

The workflow owns candidate selection, promotion, and rollback. It does not
stop or address the former `admin-web` container in the central deployment
Compose. Candidate and gateway checks run inside their containers, so the UI
does not publish an additional host port.

The gateway mounts the `nginx-conf/` directory, not an individual config file.
Promotion writes a temporary config and atomically renames it to
`nginx-conf/default.conf`; mounting the directory ensures the container sees
the replacement inode before Nginx reloads. Promotion compares the bundle
served by the gateway with the selected candidate and rolls back if the route
still serves a different release.
