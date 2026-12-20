# Security hardening checklist (P0–P2)

## P0 — tenant isolation & survival

- [ ] **`ENABLE_DB_RLS=true`** on production after soak (`docs/security/PHASE2-HARDENING.md`).
- [ ] **`BACKUP_OFFSITE_ENABLED=true`** + quarterly `verify-backup-restore.ts`.
- [ ] Tenant models: prefer `findFirst({ id, churchId })` — extension does not scope `findUnique`.
- [ ] IDOR regression test for each new tenant mutation API.

**Shipped in code (this release):** church-staff member role patch scoped by `churchId`; platform support in-app notify for operators.

## P1 — access & assets

- [ ] MFA enforced for `PLATFORM_ADMIN` and church `ADMIN` (product backlog).
- [ ] Upload URLs: `/api/v1/uploads` remains public-by-URL — plan signed URLs or auth middleware for non-public blobs.
- [ ] Production deploys from **tagged `main`** CI builds (`docs/deploy/PRODUCTION.md`).

**Shipped:** CSP + `X-Frame-Options` on web; obscured paths; `POST /auth/shortpush` only; 15m access / 4h refresh cap; server-side logout revoke; magic links 5m one-time hashed; upload magic-byte check + UUID filenames; auth audit + owner email alerts; 3 failed logins → 12h account lock; 5×404 probes → 12h IP lock; dotfile blocks; `DEBUG` blocked in production.

## P2 — detection & hygiene

- [ ] Central log shipping (PM2 → immutable store).
- [x] `pnpm audit` gate in CI for high/critical CVEs (`.github/workflows/ci.yml`).
- [ ] `AUDIT_ARCHIVE_ENABLED` when offsite backup bucket ready.

**Shipped:** `productionBrowserSourceMaps: false`; public route catalog in `OBSCURED-PATHS.md`. Periodic DAST: see [DAST.md](./DAST.md) (OWASP ZAP baseline + GitHub workflow).