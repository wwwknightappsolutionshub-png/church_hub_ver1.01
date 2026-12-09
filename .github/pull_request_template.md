## Summary

<!-- What changed and why (1–3 sentences). -->

## Deploy / release impact

- [ ] Merges to **`main`** only (production policy: `docs/deploy/PRODUCTION.md`)
- [ ] **CI green** on this PR before merge
- [ ] **Prisma migration** included — describe name / risk: …
- [ ] **One-off post-deploy scripts** listed (backfill, seed, etc.) or N/A
- [ ] **`PlatformBroadcast` RELEASE** (or explicit deferral with owner approval) for user-facing / security changes
- [ ] Release note in `docs/releases/` planned for the tag (e.g. `church_hub_verX.YY`)

## Test plan

- [ ] `pnpm deploy:preflight` or CI equivalent
- [ ] Manual smoke (API health, critical UI path): …