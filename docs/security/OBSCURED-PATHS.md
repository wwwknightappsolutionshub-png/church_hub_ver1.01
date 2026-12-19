# Obscured entry URLs

Single source of truth: `packages/shared-types/src/app-paths.ts`.

## Web routes

| Purpose | Path |
|---------|------|
| Sign in | `/shortpush` |
| Magic link consume | `/shortpush/swift` |
| Tenant signup | `/comein` |
| Forgot password | `/thanksforhelp` |
| Reset password | `/letsnotforget` |
| Platform console | `/dashboard/ops/**` |
| Leadership reports | `/dashboard/church-reports` |

Legacy paths (`/login`, `/register`, …) are **not** redirected — they hit the branded 404.

## API

| Purpose | Path |
|---------|------|
| Sign in | `POST /api/v1/auth/shortpush` |
| Sign-in OTP | `POST /api/v1/auth/shortpush/2fa` |
| Leadership inbox | `GET /api/v1/communications/church-reports` |

## Operations

- Marketing site: **no** public sign-in link — use church landing (`/c/{slug}`) → `/shortpush?church=…`.
- Email links: built via `signInUrl`, `resetPasswordUrl`, `magicConsumeUrl` helpers (server env `APP_URL`).
- Internal runbook only: do not publish obscured paths in public CMS/guide HTML.