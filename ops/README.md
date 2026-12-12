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

The GitHub workflow retries transient SSH/SCP transport failures up to four
times with exponential delays (5, 10, and 20 seconds). Authentication, host-key,
and remote command errors fail immediately. Candidate smoke checks are safe to
retry, and promotion is idempotent if the route switch succeeded but the SSH
connection dropped before GitHub received the result. Production releases are
serialized so two runs cannot consume or replace each other's candidate. The
candidate deploy, smoke test, and route switch run as ordered steps on one
GitHub runner; this avoids changing egress IP between those VPS connections.

After a successful route switch, the workflow checks free disk space. Below
5 GiB it confirms the gateway still serves the active color, then removes the
previous UI container and its image only when no other container references
that image. Cleanup does not use `docker volume prune` or remove runtime files.
This retires immediate container rollback; redeploy the prior immutable image
to restore it. Cleanup is best-effort and cannot undo a successful promotion.
