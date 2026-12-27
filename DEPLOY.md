# Deploying the institution app (Cloudflare)

This repository builds static files only. It talks to the School Desk API (the SERVER repository)
at the address in `VITE_API_URL`, which is fixed into the build.

| Where | `VITE_API_URL` |
| --- | --- |
| Local (`npm run dev`, opens http://localhost:5173) | not needed: defaults to http://localhost:3000 |
| Production | `https://api.scholarmanagement.app` |

## Cloudflare (Workers, connected to this GitHub repository)

1. Cloudflare dashboard → Workers & Pages → Create → Import a repository → this repo.
2. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
3. Build variables: `VITE_API_URL=https://api.scholarmanagement.app`.
4. DNS for `scholarmanagement.app` (one-time):
   - `*` → `A 192.0.2.1`, **proxied** (orange cloud). This lets every school subdomain reach the app.
   - `api` → `A <VPS IP>`, **DNS only** (grey cloud). The API is served by the VPS, not Cloudflare.
   - `app` and `admin` are created by `wrangler deploy` from the custom domains in `wrangler.jsonc`.

Every push to `main` then rebuilds and deploys. `wrangler.jsonc` holds the routes. Change the
domain there and in `VITE_API_URL` if you use a different one.

The API must list this app's address in its settings (`WEB_ORIGIN`, `TENANT_BASE_DOMAIN`), or
it will refuse the app's calls. See SERVER/DEPLOY.md.

## Manual deploy

```bash
VITE_API_URL=https://api.scholarmanagement.app npm run build
npx wrangler deploy
```
