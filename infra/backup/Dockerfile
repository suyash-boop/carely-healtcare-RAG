# Build context: infra/backup (see compose.prod.yaml).
# Small backup container: pg_dump/pg_restore (Postgres 16 client, matching the server)
# plus rclone for S3-compatible storage (the stack's RustFS and/or an off-site S3 bucket).
FROM postgres:16-alpine

RUN apk add --no-cache rclone tzdata curl \
    && mkdir -p /work \
    && chown postgres:postgres /work

COPY --chmod=0755 scripts/ /usr/local/bin/

# Runs as the unprivileged "postgres" user of the image (it never runs a server here).
USER postgres
WORKDIR /work

HEALTHCHECK --interval=5m --timeout=10s --start-period=1m --retries=1 \
    CMD ["/usr/local/bin/backup-healthcheck"]

ENTRYPOINT ["/usr/local/bin/backup-scheduler"]
