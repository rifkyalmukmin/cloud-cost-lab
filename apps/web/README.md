# apps/web — Dashboard (canonical)

Next.js 16 App Router dashboard for Cloud Cost Lab. All figures come from the FastAPI app in `apps/api/app/`. Demo mode needs no GCP credentials.

Legacy UI and tests from an older stack are under [`archive/origin-main/web/`](../../archive/origin-main/web/). They are not built or served by this package.

## Pages

| Route | Description |
|-------|-------------|
| `/` | Overview — MTD cost, MoM, projection, trend, breakdowns, and a FinOps health heuristic |
| `/cost` | Cost explorer (same charts as overview) |
| `/resources`, `/resources/[id]` | Inventory and detail |
| `/utilization` | Cost vs CPU scatter + utilization table |
| `/recommendations` | Prioritized recommendations with evidence |
| `/approvals` | Approve, reject, implement, verify (server-side token) |
| `/savings` | Potential vs realized, plus a paginated audit log with actor and before/after cost |
| `/budget` | Editable limit and thresholds, utilization bar, projected status, alerts |
| `/forecast` | 30-day range and daily table |
| `/anomalies` | Z-score spikes from `/api/anomalies` |
| `/policies` | Governance results from `/api/policies` |
| `/system` | API health, readiness, billing freshness, and SLO status |
| `/reports` | Weekly markdown report from cost, anomalies, budget, and open savings |
| `/ai` | Read-only cost advisor (`POST /api/ai/ask`) |

Not implemented yet: `/settings`.

## Layout

```text
apps/web/
├── app/                     routes + `app/api/savings/...` and `app/api/budget` proxies for mutations
├── components/
│   ├── nav/app-shell.tsx    sidebar + mobile drawer + API status
│   ├── layout/page-frame.tsx shared page header
│   ├── dashboard/           overview charts
│   ├── …                    feature folders per area
│   └── ui/                  shadcn primitives
├── lib/api.ts               typed client for `/api/*`
└── next.config.ts           rewrites `/api` and `/health` to the backend
```

## Setup (npm dev)

```bash
cd apps/web
cp .env.example .env.local
npm ci
npm run dev
```

Open **http://localhost:3000** (preferred over `127.0.0.1:3000` so CORS matches the API).

### Environment (`apps/web/.env.local`)

| Variable | Purpose |
|----------|---------|
| `API_TOKEN` | Server-only; used by the approvals and budget proxies (`Authorization: Bearer`) |
| `API_PRINCIPAL` | Documented label; must match the API’s `API_PRINCIPAL` |
| `API_BASE_URL` | Backend URL for server-side rewrites and proxy (default `http://127.0.0.1:8000`) |
| `NEXT_PUBLIC_API_URL` | Optional. Leave **empty** in local dev so the browser calls same-origin `/api/*` via Next rewrites |

**Approvals and budget saves:** `API_TOKEN` must match the API’s `API_TOKEN` (`dev-demo-token` in the default demo). The browser never receives the token. A saved budget stays in the API process and returns to the $500 demo default when that process restarts.

## Commands

```bash
npm run dev      # development server
npm run build    # production build (typecheck + lint)
npm run lint     # ESLint
```

CI runs `npm ci`, `npm run build`, and `npm run lint` from this directory.

## Docker

Root `docker compose up -d` builds and runs this app on port 3000. Compose sets `API_BASE_URL=http://api:8000` for the container and passes the same `API_TOKEN` / `API_PRINCIPAL` as the API service.