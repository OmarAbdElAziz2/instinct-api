# instinct-api

Shared Node.js + MongoDB backend for four projects: **WIRD**, **DevVault**, **Dukkan** and **مصر اليوم (Masr)**.

One Express service, one MongoDB Atlas cluster, four databases, four route namespaces.

```
https://<service>.onrender.com/api/wird       -> database wird
https://<service>.onrender.com/api/devvault   -> database devvault
https://<service>.onrender.com/api/dukkan     -> database dukkan
https://<service>.onrender.com/api/masr       -> database masr
https://<service>.onrender.com/health         -> Mongo connectivity report
```

## Stack

- Node.js 20+ / Express 4 / Mongoose 8
- MongoDB Atlas M0 (free tier), one cluster, four databases
- JWT access (15 min) + refresh (30 days) tokens, bcrypt password hashes
- No secrets in the repo: every credential comes from environment variables

## Layout

```
server.js          Express app: CORS, /health, mounts /api/<app>
db.js          One Mongoose connection per app database
models.js      Schemas per app (User + app models)
auth.js        register / login / me / refresh / password / logout + middleware
routes.js      Per-app REST routes
seed.js        Per-app seed script (owner login + demo login + sample data)
```

## Environment variables

Set these on the host (Render dashboard -> Environment). Never commit them.

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | yes | Atlas SRV connection string. No database name in it: each app picks its own. |
| `JWT_SECRET` | yes | Access token signing key (`openssl rand -base64 48`). |
| `JWT_REFRESH_SECRET` | yes | Refresh token signing key (different value). |
| `PORT` | no | Defaults to 10000 (Render's default). |
| `CORS_ORIGINS` | no | Extra allowed origins, comma separated. `*.github.io`, `localhost` and native app shells are allowed already. |
| `ACCESS_TOKEN_TTL` | no | Default `15m`. |
| `REFRESH_TOKEN_TTL` | no | Default `30d`. |
| `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` | seed only | The personal login created in every app. |
| `SEED_DEMO_PASSWORD` | seed only | Password for `demo@wird.app`, `demo@devvault.app`, `demo@dukkan.app`, `demo@masr.app`. |

## API

Auth (same shape under every app prefix, e.g. `/api/wird/auth`):

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/register` | `{email, password, name}` -> 201 `{user, accessToken, refreshToken}` |
| POST | `/auth/login` | `{email, password}` -> `{user, accessToken, refreshToken}` |
| GET | `/auth/me` | `Authorization: Bearer <accessToken>` |
| POST | `/auth/refresh` | `{refreshToken}` -> new pair |
| PATCH | `/auth/password` | `{currentPassword, newPassword}`, revokes old tokens |
| POST | `/auth/logout` | revokes refresh tokens (bumps tokenVersion) |

App routes:

- **wird**: `GET/PUT /goal`, `GET/POST /logs`, `PATCH/DELETE /logs/:id`, `GET /stats`
- **devvault**: `GET/POST /snippets`, `GET/PATCH/DELETE /snippets/:id`, `GET /tags`, `GET /stats`
- **dukkan**: `GET /products`, `GET /products/:slug`, admin `POST/PATCH/DELETE /products`, `GET /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/:productId`, `POST /orders`, `GET /orders`, `GET /orders/:id`, admin `PATCH /orders/:id`
- **masr**: `GET /articles`, `GET /articles/:slug`, admin `POST/PATCH/DELETE /articles`, `GET /categories`, `GET /bookmarks`, `POST/DELETE /bookmarks/:articleId`

Roles: `owner` and `admin` can manage products/articles/orders. Everyone else can only read public content and their own data.

## Seed

```bash
npm run seed            # all four apps
npm run seed:wird       # one app
```

The seed is idempotent: it upserts the owner and demo users and replaces the sample data it owns.

## Deploy procedure (free tier, no card)

See `DEPLOY.md`.
