# Deploying Carely to a server

This guide puts the whole Carely backend (API, background jobs, database, file storage and
HTTPS) on one Ubuntu 24.04 server, for example an AWS EC2 instance. It assumes no DevOps
background: run the commands in order and check the result of each step.

Everything runs in Docker containers, described in `compose.prod.yaml`. Settings and secrets
live in one file on the server, `.env.production`, which is never committed.

```
 phones / browsers
        |  HTTPS (443), HTTP (80, redirects to HTTPS)
        v
  +-----------+      public network        +-----------------+
  |   caddy   | -------------------------> |       api       |  FastAPI, 2 processes
  +-----------+                            +-----------------+
  certificates,                                     |
  security headers,          private network (no internet access)
  20 MB upload limit                                |
              +-----------+-----------+-------------+-----------+----------+
              | postgres  |   redis   |   storage   |  worker   |  beat    |
              | pgvector  | password, |  (RustFS,   |  Celery   | schedule |
              |           | appendonly|   files)    |           |          |
              +-----------+-----------+-------------+-----------+----------+
                 migrate (runs once per deploy, then exits)   backup (nightly)
```

Only Caddy is reachable from the internet (ports 80 and 443). The database, Redis and file
storage have no ports on the server at all.

---

## 1. Create the server

**Instance size.** `t3.large` (2 vCPU, 8 GB) is the comfortable choice. `t3.medium`
(2 vCPU, 4 GB) works for a pilot if you add swap (step 2). Measured idle use is about
1.2 GB for the whole stack; the API and worker each grow when they process documents.

**Disk.** 30 GB gp3 or more. Database, uploaded files, backups kept on the server and Docker
images all live here.

**Operating system.** Ubuntu Server 24.04 LTS (64-bit x86).

**Elastic IP.** Allocate one and attach it to the instance, so the address never changes
(DNS points at it).

**Security group** (the AWS firewall):

| Type  | Port | Source              | Why                                  |
|-------|------|---------------------|--------------------------------------|
| SSH   | 22   | My IP (your own IP) | You administering the server         |
| HTTP  | 80   | 0.0.0.0/0 and ::/0  | Certificates and redirect to HTTPS   |
| HTTPS | 443  | 0.0.0.0/0 and ::/0  | The app                              |
| Custom UDP | 443 | 0.0.0.0/0 and ::/0 | Optional: HTTP/3 (faster on phones) |

Do not open 5432, 6379, 8000 or 9000. Nothing listens there on the server anyway.

Connect with the key pair you chose:

```bash
ssh -i ~/path/to/key.pem ubuntu@<elastic-ip>
```

## 2. Prepare Ubuntu

Updates, automatic security updates and (on 4 GB servers) 4 GB of swap:

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install unattended-upgrades git
sudo dpkg-reconfigure -plow unattended-upgrades   # answer "Yes"

# Only on t3.medium / 4 GB machines:
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 3. Install Docker

Docker's official packages (includes `docker compose`):

```bash
sudo apt -y install ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt update
sudo apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker ubuntu
```

Log out and back in (so the `docker` group applies), then check:

```bash
docker run --rm hello-world
docker compose version
```

## 4. Get the code

```bash
cd ~
git clone https://github.com/<your-account>/<your-repo>.git carely
cd ~/carely
```

If the repository is private, create a read-only **deploy key** on the server
(`ssh-keygen -t ed25519`, then add `~/.ssh/id_ed25519.pub` under the repository's
Settings > Deploy keys) and clone with the `git@github.com:...` address instead.

A shortcut so every command below stays short. Add it to `~/.bashrc` so it survives logins:

```bash
echo "alias carely='docker compose --project-directory ~/carely --env-file ~/carely/.env.production -f ~/carely/compose.prod.yaml'" >> ~/.bashrc
source ~/.bashrc
```

From now on `carely <command>` means `docker compose <command>` for the production stack.

## 5. DNS records

At your domain registrar or DNS provider, create two **A records** pointing at the
Elastic IP (use your own names):

| Name               | Type | Value        | Used for               |
|--------------------|------|--------------|------------------------|
| `api.example.com`  | A    | <elastic-ip> | The API (required)     |
| `app.example.com`  | A    | <elastic-ip> | The web app (optional) |

Check from the server (it can take a few minutes to an hour to appear):

```bash
getent hosts api.example.com
```

Caddy can only get HTTPS certificates once these names resolve to the server and ports 80
and 443 are open.

## 6. Fill in `.env.production`

```bash
cd ~/carely
cp .env.production.example .env.production
chmod 600 .env.production
```

Generate the five secrets (each line prints a fresh random value; copy them into the file):

```bash
for name in POSTGRES_PASSWORD APP_DB_PASSWORD REDIS_PASSWORD S3_SECRET_KEY JWT_SECRET; do
  echo "$name=$(openssl rand -hex 32)"
done
```

Then edit the file:

```bash
nano .env.production
```

At minimum set: `API_DOMAIN`, `APP_DOMAIN` (if you use the web app), `ACME_EMAIL`, the five
secrets above, `APP_URL`, `CORS_ORIGINS`, `EMAIL_FROM`, and the keys of the services you use
(`RESEND_API_KEY`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `SARVAM_API_KEY`). Every variable is
explained in the file itself.

Rules worth knowing:

- Use hex values (`openssl rand -hex 32`) for passwords: some are placed inside connection
  URLs, where `@ : / #` would break them.
- The app refuses to start in production with unsafe settings: a `JWT_SECRET` shorter than
  32 characters, development storage keys, `localhost` in `CORS_ORIGINS`, and so on. It
  prints the list in the `migrate` logs (step 7).
- Never commit `.env.production`, paste it into chat, or email it. It is git-ignored.

Check the file is complete (prints nothing if all required values are there):

```bash
carely config --quiet
```

## 7. First deploy

```bash
cd ~/carely
carely up -d --build
```

The first build takes a few minutes. What happens, in order:

1. `postgres`, `redis` and `storage` start and become healthy.
2. `migrate` creates the database tables as the owner role, creates the restricted
   `carely_app` role with `APP_DB_PASSWORD` and turns on row-level security, then exits.
3. `api`, `worker` and `beat` start (they connect as `carely_app`), then `caddy` and `backup`.
4. Caddy obtains HTTPS certificates for your domains.

Check everything (give it a minute; all should say `healthy`, and `migrate` `Exited (0)`):

```bash
carely ps -a
```

Check the API from anywhere:

```bash
curl https://api.example.com/health
```

You should see `"status":"ok"` with `database`, `redis`, `storage` and `worker` all `ok`.
(`worker` turns `ok` within a minute of starting.)

If something isn't healthy, see [Troubleshooting](#15-troubleshooting).

## 8. First admin and sample data

Make yourself an admin (admins approve doctors). Then sign in with that email in the app:

```bash
carely run --rm api python -m app.scripts.create_admin you@example.com
```

Optional: load the sample data (3 sample doctors, the medicine catalogue and the 76-document
sample knowledge base; safe to run twice). With `VOYAGE_API_KEY` set, the knowledge base is
embedded with Voyage, which uses a little of its free tier:

```bash
carely run --rm api python -m app.scripts.seed
```

Sample accounts use `@example.com` addresses, which never receive email.

## 9. Point the mobile app at the server

The app reads the API address from `EXPO_PUBLIC_API_URL` **when it is built**.

- **Development on your computer**, against the live server:

  ```bash
  EXPO_PUBLIC_API_URL=https://api.example.com pnpm mobile
  ```

- **Installable builds (EAS)**: set it for the build profile in `apps/mobile/eas.json`
  (`"env": { "EXPO_PUBLIC_API_URL": "https://api.example.com" }`) or as an EAS environment
  variable, then build. Rebuild the app after changing the address.

Phones need no CORS setting. Only the web app (next step) needs its address in
`CORS_ORIGINS`.

## 10. Web app (optional)

Caddy can serve the Expo web build of the app on `APP_DOMAIN`. Build it on the server (a few
minutes; it bakes in `https://API_DOMAIN`) and copy it into place:

```bash
carely --profile web build web-build
carely --profile web run --rm web-build
```

Open `https://app.example.com`. Repeat both commands after each update to show the new
version. Make sure `CORS_ORIGINS` contains `https://app.example.com` and that `APP_URL`
(where email buttons point) is set to it.

## 11. Updating (redeploying)

```bash
cd ~/carely
git pull
carely up -d --build
carely ps -a
```

`migrate` runs again and applies any new database changes before the new API starts. If it
fails, the API, worker and beat stay stopped (so no app runs against a half-updated
database) until you fix the cause: read `carely logs migrate`. Database changes are not
undone automatically, so take a backup before big updates:

```bash
carely run --rm backup backup-now
```

To go back to an earlier version of the code: `git log --oneline`, then
`git checkout <commit>` and `carely up -d --build`. If that version's database was older,
restore the backup you took (section 13).

Clean up old images now and then:

```bash
docker image prune -f
```

## 12. Logs

```bash
carely logs -f api              # API (Ctrl+C to stop following)
carely logs -f worker beat      # background jobs
carely logs --since 1h caddy    # access logs (JSON, one line per request)
carely logs migrate             # last migration run
carely logs backup              # backups
```

Logs rotate automatically (5 files of 10 MB per container). Slow database queries (over one
second) are logged without their values, so no patient data ends up in logs.

Resource use per container:

```bash
docker stats --no-stream
```

## 13. Backups and restores

### What is backed up

- **Database**: every night at `BACKUP_TIME` (02:30 by default, in `TZ`), the `backup`
  container runs `pg_dump` (compressed custom format) plus a dump of the database roles,
  checks that the dump can be read back, and uploads it with a checksum file.
- **Where**: to the stack's own RustFS (bucket `carely-backups`) and, if you set
  `BACKUP_S3_BUCKET`, to an off-site S3 bucket. The RustFS copy lives on the same disk as the
  database: it helps with mistakes, not with losing the server. **Set up the off-site
  bucket.**
- **Retention**: 14 daily and 8 weekly backups (the weekly copy is the Sunday one). Older
  ones are deleted automatically.
- **Uploaded files** (documents, photos, audio in RustFS): copied every night to the
  off-site bucket under `<prefix>/files/`. The copy only adds files and never deletes, so a
  file removed by mistake can still be recovered. (When a patient's data must be erased, also
  delete it from that folder.)

### Set up the off-site bucket (AWS S3)

1. In the S3 console, create a bucket (for example `carely-backups-<random>`) in a region
   of your choice. Keep "Block all public access" on. Turn on **Bucket Versioning**, and add
   a lifecycle rule that deletes noncurrent versions after 30 days.
2. In IAM, create a user `carely-backup` with no console access and attach this inline
   policy (replace the bucket name), then create an access key for it:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:ListBucket"],
         "Resource": "arn:aws:s3:::carely-backups-xxxx"
       },
       {
         "Effect": "Allow",
         "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::carely-backups-xxxx/*"
       }
     ]
   }
   ```

3. In `.env.production` set `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY`
   and `BACKUP_S3_SECRET_KEY`, then apply:

   ```bash
   carely up -d backup
   ```

   (Instead of keys you can give the instance an IAM role with the same policy and leave the
   keys empty. Containers then need the metadata hop limit raised to 2:
   `aws ec2 modify-instance-metadata-options --instance-id <id> --http-tokens required --http-put-response-hop-limit 2`.)

4. Optional: create a free check at healthchecks.io and put its URL in `BACKUP_PING_URL`, so
   you get an email if a night's backup doesn't happen.

### Take a backup now and list backups

```bash
carely run --rm backup backup-now
carely run --rm backup backup-list            # off-site if configured, else local
carely run --rm backup backup-list local
```

The `backup` container's health turns `unhealthy` if no backup has succeeded for 26 hours
(`carely ps`).

### Restore drill (safe; do this once a month)

Restore the latest backup into a separate database, look at it, then delete it. The live
database is not touched:

```bash
carely run --rm backup backup-restore --into carely_restore_check latest
carely exec postgres sh -c 'psql -U "$POSTGRES_USER" -d carely_restore_check -c "select count(*) from users"'
carely exec postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "drop database carely_restore_check"'
```

### Restore over the live database

This replaces all current data with the backup. Pick the backup (`backup-list`), then:

```bash
carely stop api worker beat
carely run --rm backup backup-restore --yes latest            # or a name from backup-list
carely up -d
curl https://api.example.com/health
```

Add `--from local` or `--from offsite` to choose where to read from. The restore drops and
recreates the database, recreates the roles, sets the `carely_app` password from
`APP_DB_PASSWORD`, and restores everything in a single transaction (all or nothing).

### Restore onto a brand-new server (the server is gone)

1. Do steps 1 to 6 on the new server. Use the **same** `.env.production` values as before if
   you have them (keep a copy in a password manager). At least the off-site `BACKUP_S3_*`
   settings must be filled in. `JWT_SECRET` may be new (everyone just signs in again).
2. Start only the database, storage and backup container, and restore the database:

   ```bash
   carely up -d --build postgres storage backup
   carely run --rm backup backup-restore --from offsite --yes latest
   ```

3. Copy the uploaded files back into the new RustFS:

   ```bash
   carely run --rm backup sh -c '. backup-common; rclone mkdir "store:$S3_BUCKET" && rclone copy "$OFFSITE_FILES" "store:$S3_BUCKET" --transfers 4'
   ```

4. Start everything and check:

   ```bash
   carely up -d
   carely ps -a
   curl https://api.example.com/health
   ```

## 14. Rotating secrets

Rotate a secret whenever it may have leaked (pasted in a chat, a screenshot, a shared
screen, a former team member) and otherwise once or twice a year. After editing
`.env.production`, `carely up -d` restarts only the containers whose settings changed.

**Do this now for the Resend key**, because it was pasted into a chat:

1. In the Resend dashboard, open **API Keys**, create a new key (sending access, limited to
   your domain), and **delete the old key**.
2. Put the new key in `RESEND_API_KEY` in `.env.production` (and in your local `.env` if you
   use it there).
3. Apply and test:

   ```bash
   carely up -d
   carely logs --since 5m worker | grep -i email
   ```

**Other API keys** (`ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `SARVAM_API_KEY`,
`BACKUP_S3_*`): the same three steps. Create the new key in the provider's console, revoke
the old one, update `.env.production`, `carely up -d`.

**`JWT_SECRET`**: set a new value and `carely up -d`. Everybody is signed out and signs in
again; nothing else is affected.

**`REDIS_PASSWORD`** and **`S3_SECRET_KEY`** / `S3_ACCESS_KEY`: set new values and
`carely up -d`. Redis and RustFS restart with the new credentials and every client follows.
(Tested: queued jobs and stored files are kept.)

**`APP_DB_PASSWORD`** (the app's database password): set the new value in
`.env.production`, update the role in the database, then restart:

```bash
carely run --rm backup set-app-db-password
carely up -d
```

**`POSTGRES_PASSWORD`** (the owner): Postgres only reads it when the database is first
created, so change it inside the database first (type the new value twice when asked), then
put the same value in `.env.production`:

```bash
carely exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\password $POSTGRES_USER"'
nano .env.production
carely up -d
```

## 15. Troubleshooting

**`carely ps` shows `migrate` as `Exited (1)`** and the API isn't running:

```bash
carely logs migrate
```

"Not safe to run in production" lists settings to fix in `.env.production` (then
`carely up -d`). A database error means a migration failed: nothing was half-applied
(migrations run in a transaction); fix the cause or roll back the code.

**HTTPS doesn't work / browser warns about the certificate:**

```bash
carely logs caddy | grep -i -E "error|acme"
```

Usually DNS doesn't point at the server yet, or port 80/443 is closed in the security group.
Caddy retries by itself; Let's Encrypt limits repeated failures, so fix the cause before
restarting many times.

**502 Bad Gateway**: Caddy is up but the API isn't. `carely ps -a` and `carely logs api`.

**`/health` says `worker` error**: `carely logs worker beat`. The worker and beat must both
run; the heartbeat goes beat -> Redis -> worker every minute.

**Out of memory** (containers restarting, `docker stats` near the limits): use a bigger
instance, add swap, or lower `API_WORKERS`/`CELERY_CONCURRENCY` to 1. The memory limits per
container can be raised with `API_MEMORY_LIMIT` and `WORKER_MEMORY_LIMIT` (for example
`2g`).

**Disk full**: `df -h` and `docker system df`. Remove old images with
`docker image prune -f`; backups kept on the server are pruned automatically.

## Reference

| Item | Value |
|------|-------|
| Compose file | `compose.prod.yaml` (project name `carely`) |
| Settings | `.env.production` (template: `.env.production.example`) |
| Caddy config | `infra/caddy/Caddyfile.prod` |
| Image | `services/api/Dockerfile` (API, worker, beat, migrate; runs as uid 1000) |
| Backup scripts | `infra/backup/scripts/` (`backup-now`, `backup-list`, `backup-restore`, `set-app-db-password`) |
| Web app build | `infra/web/Dockerfile` (compose profile `web`) |
| Health | `GET /health` (all dependencies), `GET /health/live` (API process only) |
| Memory limits | postgres 1 GB, api 1.5 GB, worker 1.5 GB, storage 512 MB, beat 384 MB, redis/caddy/backup 256 MB |
| Volumes | `carely_postgres-data`, `carely_redis-data`, `carely_storage-data`, `carely_caddy-data` (certificates), `carely_caddy-config`, `carely_web-dist`, `carely_backup-work` |

Never run `carely down -v`: `-v` deletes the volumes, which means the database and every
uploaded file. `carely down` (without `-v`) is safe.
