# Roadmap

Roadmap tool built with Vite, React, Tailwind CSS, and serverless Upstash-backed auth.

## Stack

- Frontend: Vite, React, Tailwind CSS
- Backend: Vercel serverless functions + Upstash Redis
- Auth: TOTP, password sessions, and WebAuthn/passkeys

## Local Setup

```bash
pnpm install
cp .env.example .env.local
pnpm run dev:api
pnpm dev
```

The local API server loads environment variables from `.env.local` or `.env`.

## Environment Variables

Set these values in `.env.local` and in Vercel project settings:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `JWT_SECRET`
- `WEBAUTHN_ORIGIN`
- `WEBAUTHN_RP_ID`
- `VITE_API_BASE_URL`

## Deployment

1. Push the repository to GitHub.
2. Import it into Vercel.
3. Add the environment variables above in the Vercel dashboard.
4. Deploy from the default branch.

## Notes

- Use `pnpm` for installs and scripts.
- The public roadmap is available at `/`.
- The admin panel is available at `/roadmap-manage`.

### API Endpoints

Reads are public (filtered by project visibility); every write requires a signed-in account with a sufficient role.

**For agents**
- `GET /llms.txt` — site summary ([llmstxt.org](https://llmstxt.org) format), links to the data below
- `GET /llms/progress.json` — same data as structured JSON
- `GET /llms/progress` — live Markdown of public projects (status, progress, stages, sub-items, links); password-protected/hidden projects and notes are never included. Set `PUBLIC_URL` to force the origin used in absolute links.

**Roadmap**
- `GET /api/roadmap` — whole snapshot (projects, stages, links) for the current viewer
- `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/:projectId`
- `POST /api/projects/:projectId/unlock` — `{ password }` → project access token (send as `x-project-access`)
- `GET/POST /api/projects/:projectId/stages`, `POST .../stages/reorder`, `GET/PUT/DELETE .../stages/:stageId`
- `POST/DELETE .../stages/:stageId/notes` — internal notes (never public)
- `GET/POST .../stages/:stageId/links`, `PUT/DELETE .../links/:linkId`
- `POST /api/admin/init` — seeds sample data (admin only)

**Roles**: `admin` (everything, users, visibility, passwords), `moderator` (edit stages, links, notes, project details),
`viewer` (read-only panel). Visibility per project: `public`, `password`, `hidden`.

**Auth** (`/api/auth/...`)
- Setup (first admin only): `init`, `verify-totp`, `set-password` (returns 10 recovery codes once)
- Login: `login/password` → `login/totp` | `login/recovery`; passkeys: `webauthn/auth/start|complete`
- First login with a one-time password: `login/enroll/start|complete` (choose password + authenticator)
- Account (signed in): `me`, `logout`, `security`, `webauthn/register/start|complete`, `passkeys/rename|delete`,
  `totp/setup|confirm|disable`, `recovery-codes/regenerate`, `password/change`, `sessions/revoke|revoke-others`
- Users (admin): `GET/POST users` (login + role → one-time password shown once), `users/role`, `users/reset`, `users/delete`

### Account recovery

- Lost phone/passkey: sign in with a **recovery code** (each works once; regenerate in *Ochrona*).
- Lost everything: an admin resets you in *Użytkownicy* (new one-time password, 2FA wiped), or with database access:
  `pnpm recover list | reset-2fa <user> | set-password <user> | create <user>`.
