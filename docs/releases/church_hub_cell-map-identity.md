# Cell map & membership contact release

**Version:** `2026.12.14-cell-map-identity`

## Post-deploy

```bash
cd apps/api
pnpm exec ts-node --transpile-only scripts/seed-cell-map-identity-release.ts
```

Creates `PlatformBroadcast` kind=`RELEASE` and in-app What's New notifications for active users.

## Notes

- Cell map geocode results are cached in Redis (`cell-map:geocode:v1:*`) when cache is enabled; external lookups are capped per church per hour.
- Member soft-delete with contact release cannot be restored from trash; re-add as a new member.