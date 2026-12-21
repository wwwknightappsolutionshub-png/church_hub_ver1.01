# Production deployment policy

**Mandatory for every production change on Church Hub VPS.**

After deploy, confirm sign-in at **`/shortpush`** (not `/login`). See [OBSCURED-PATHS.md](../security/OBSCURED-PATHS.md) and [HARDENING-P0-P2.md](../security/HARDENING-P0-P2.md).

Public host: https://church-hub.wazconnect.com  
Repo path on server: `/www/wwwroot/church-hub.wazconnect.com`

## Policy (non-negotiable)

1. **Production tracks `main` only via immutable release tags** — not feature branches, not detached experiments on the server.
2. **Never deploy a commit that has not passed CI on `main`** (type-check, tests, API build, `next build`). See `.github/workflows/ci.yml`.
3. **VPS updates use repo scripts only** — `scripts/deploy/vps-deploy-release.sh` or `scripts/deploy/vps-update.sh` with documented env vars. Do not hand-roll `pnpm build` + `pm2 restart` unless recovering from a documented incident.
4. **Long builds on VPS** must use `nohup` or `tmux` (see below). aaPanel SSH sessions disconnect; that must not kill deploy.
5. **User-facing or security releases** need `PlatformBroadcast` `kind=RELEASE` (seed script or admin Messaging) per security governance.

## Release workflow (developer machine + GitHub)

```mermaid
flowchart LR
  A[Feature branch] --> B[PR into main]
  B --> C[CI green]
  C --> D[Merge main]
  D --> E[Preflight locally optional]
  E --> F[Tag on main]
  F --> G[VPS: deploy tag]
  G --> H[vps-verify + post-deploy scripts]
```

### 1 — Ship through `main`

- Open a PR **into `main`**.
- Complete the PR checklist (`.github/pull_request_template.md`).
- Wait for **CI** to pass on the PR merge commit.

### 2 — Preflight (recommended before tagging)

Same compile steps the VPS runs (catches `next build` type errors and API strict types):

```bash
./scripts/deploy/preflight.sh
```

Or: `pnpm deploy:preflight` from repo root.

### 3 — Tag the release on `main`

Use an **annotated** tag. Prefer project convention `church_hub_verX.YY` (see `docs/releases/`) or semver `v1.12.0`.

```bash
git checkout main
git pull --ff-only origin main
git log -1 --oneline   # must match the CI-green commit you intend

git tag -a church_hub_ver1.12 -m "church_hub_ver1.12: short summary"
git push origin church_hub_ver1.12
```

Add or update a note in `docs/releases/` for the tag (migrations, one-off scripts, smoke checks).

### 4 — Deploy on VPS (tagged release)

```bash
cd /www/wwwroot/church-hub.wazconnect.com
chmod +x scripts/deploy/*.sh

mkdir -p logs
LOG=logs/deploy-$(date +%Y%m%d-%H%M).log
nohup ./scripts/deploy/vps-deploy-release.sh church_hub_ver1.12 > "$LOG" 2>&1 &
echo "tail -f $LOG"
```

Wait for log line: `Deployed <sha> under PM2` and local health checks.

**Hotfix on `main` without a new tag** (emergency only — prefer a new tag):

```bash
cd /www/wwwroot/church-hub.wazconnect.com
GIT_BRANCH=main nohup ./scripts/deploy/vps-update.sh > logs/deploy-$(date +%Y%m%d-%H%M).log 2>&1 &
```

### 5 — Verify

```bash
./scripts/deploy/vps-verify.sh
pm2 list | grep church-hub
curl -s http://127.0.0.1:4000/api/v1/health | head -c 400
```

### 6 — Post-deploy (when release notes say so)

`vps-update.sh` runs `prisma migrate deploy`. It does **not** run data backfills or RELEASE seeds.

```bash
cd /www/wwwroot/church-hub.wazconnect.com/apps/api
npx prisma migrate status
# One-off scripts from docs/releases/<your-release>.md, e.g.:
pnpm exec ts-node --transpile-only scripts/backfill-member-contact-phones.ts
pnpm exec ts-node --transpile-only scripts/seed-contact-identity-release.ts
pnpm exec ts-node --transpile-only scripts/seed-security-auth-hardening-release.ts
pnpm exec ts-node --transpile-only scripts/seed-cell-map-identity-release.ts
```

## Rollback

Deploy the **previous known-good tag** (do not `git reset` to arbitrary SHAs without a tag name in the runbook):

```bash
cd /www/wwwroot/church-hub.wazconnect.com
nohup ./scripts/deploy/vps-deploy-release.sh church_hub_ver1.11 > logs/deploy-rollback.log 2>&1 &
```

Database rollbacks are **forward-only** unless a release doc specifies a safe revert migration.

## GitHub settings (enable once)

- **Default branch:** `main`
- **Branch protection on `main`:** require PR, require status check **CI / lint-and-test**, disallow force-push
- **Tags:** optional ruleset requiring signed tags for production admins

## Forbidden on production VPS

| Do not | Why |
|--------|-----|
| `git reset --hard origin/feat/...` for routine deploy | Bypasses release policy and CI |
| Deploy from a laptop branch never merged to `main` | Untested on CI |
| `tail -f logs/deploy-*.log` | Mixes old and new deploy logs |
| Stop deploy mid-build then `pm2 start` only one app | Leaves partial standalone / version skew |
| Compile-time Google Fonts (`next/font/google`) on VPS | Build-time network failures; use runtime fonts in `layout.tsx` |

## Faster deploys (auto plan + overrides)

**Wall-clock** on the VPS is dominated by **`next build`** (often 10–25+ minutes on 8 GiB + swap). `vps-update.sh` **chooses what to compile** before building:

1. **`HEAD` equals `logs/.last-deploy-sha`** and API + web artifacts exist → **skip both** compiles (migrate + PM2 only). No env var required.
2. **Otherwise** → `git diff` from `.last-deploy-sha` to `HEAD`:
   - `apps/web/**` only → **web compile**
   - `apps/api/**` only → **API compile**
   - both app trees → **full compile**
   - `packages/shared-types/**`, `pnpm-lock.yaml`, or root workspace manifests → **full compile** (safe default)
   - docs/scripts-only → **skip compile** (still migrate + PM2)

The log line **`==> Build plan: compile API=… web=…`** is the source of truth for each run.

| Override | Effect |
|----------|--------|
| **`FORCE_REBUILD=1`** | Always compile API + web (ignore auto plan). |
| **`BUILD_WEB_ONLY=1`** / **`BUILD_API_ONLY=1`** | Force one side (overrides path detection). |
| **`DEPLOY_SKIP_BUILD=1`** | Explicit skip when re-running the **same** commit (redundant with auto; still honored). |
| **Build in CI, ship artifacts** | Long-term: no VPS compile (not wired yet). |

Routine tagged deploy (auto plan):

```bash
nohup ./scripts/deploy/vps-deploy-release.sh church_hub_ver1.19.4 > logs/deploy-$(date +%F-%H%M).log 2>&1 &
tail -f logs/deploy-2026-12-21-1200.log   # single file only — never deploy-*.log glob
```

Force full compile after a bad partial build:

```bash
FORCE_REBUILD=1 ./scripts/deploy/vps-update.sh
```

**RAM:** Web-only or skip-compile deploys avoid Nest `next build` OOM on small VPS hosts; use **tmux** for any compile.

## Related docs

| Doc | Purpose |
|-----|---------|
| [AAPANEL-church-hub.wazconnect.com.md](./AAPANEL-church-hub.wazconnect.com.md) | First-time VPS + Nginx + env |
| [../releases/](../releases/) | Per-version migrations and scripts |
| `scripts/deploy/vps-update.sh` | Build, migrate, PM2, health checks |
| `scripts/deploy/vps-deploy-release.sh` | Fetch tag + invoke update |
| `scripts/deploy/preflight.sh` | Local/CI-parity build gate |