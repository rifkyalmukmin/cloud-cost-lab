# apps/api — Backend (canonical)

FastAPI backend for Cloud Cost Lab. **Use `app/`** — this is what `uvicorn`, Docker, and CI run today.

Legacy code from an older merge (`src/costlab/`, `alembic-costlab/`, `costlab-tests/`) lives in the repo for reference only. Do not run migrations or tests from those paths unless you are explicitly working on that archive.

## Layout

```text
apps/api/
├── app/
│   ├── main.py              FastAPI app, CORS, lifespan (optional Postgres lifecycle)
│   ├── config.py            settings (DEMO_MODE, API_TOKEN, API_PRINCIPAL, DATABASE_URL, …)
│   ├── auth.py              Bearer token + principal for savings mutations
│   ├── routers/             REST routes under /api/*
│   ├── services/            cost, resources, recommendations, savings, budget, …
│   ├── recommendations/     rule engine (Idle, Oversized, disk, retention, anomaly)
│   ├── providers/           mock + optional GCP BigQuery billing
│   ├── persistence.py       Alembic bind + lifecycle when PERSIST_LIFECYCLE=true
│   └── observability/       metrics middleware, SLI/SLO helpers
├── alembic/versions/        20261125_0001 … 0002 (canonical schema)
├── tests/                   pytest (338 tests, 80% coverage gate)
├── requirements.txt         production deps
├── requirements-dev.txt     pytest, ruff, mypy, coverage
└── Dockerfile               production image (app + alembic)
```

## Endpoints (summary)

| Area | Prefix |
|------|--------|
| Health | `GET /health`, `GET /ready`, `GET /data-freshness` |
| Cost | `GET /api/cost`, `/explore`, `/trend`, `/by-service`, `/by-project`, `/by-environment`. Optional `service`, `project`, and `environment` filters. `/explore` compares a date window with the previous window of the same length. |
| Resources | `GET /api/resources`, `/api/resources/{id}` |
| Utilization | `GET /api/utilization`, `/cost-vs-utilization/data` |
| Recommendations | `GET /api/recommendations` |
| Savings lifecycle | `GET /api/savings`, `GET /api/savings/audit-log?page&page_size`, `POST /api/savings/{id}/approve|reject|implement|verify` |
| Budget, forecast, anomalies, policies | `GET /api/budget`, `PUT /api/budget`, `/forecast`, `/anomalies`, `/policies` |
| Reports | `GET /api/reports/weekly` composes the cost explorer, anomaly detector, monthly budget, and open savings into markdown |
| FinOps score | `GET /api/finops-score` returns six dimensions and their mean. The label is a project-specific heuristic. |
| AI (read-only) | `POST /api/ai/ask` |
| Observability | `GET /api/observability/metrics`, `/slo`, `/alerts` |

OpenAPI: http://localhost:8000/docs

## Authentication (savings mutations and budget updates)

`POST /api/savings/*` and `PUT /api/budget` require:

- `API_TOKEN` and `API_PRINCIPAL` set on the API process
- Header `Authorization: Bearer <API_TOKEN>`
- The actor stored in the audit log is **API_PRINCIPAL**, not a field in the JSON body

Read endpoints and `POST /api/ai/ask` do not require a token.

## Configuration

See [`/.env.example`](../../.env.example). Common variables:

| Variable | Purpose |
|----------|---------|
| `DEMO_MODE` | `true` (default): mock billing, frozen demo date 26 Aug 2026 |
| `DATABASE_URL` | Postgres when using persistence |
| `PERSIST_LIFECYCLE` | `true` in Docker Compose: migrate + store recommendation state |
| `API_TOKEN` / `API_PRINCIPAL` | Required for approve / reject / implement / verify and for `PUT /api/budget`. When `APP_ENV` is `production` or `prod`, startup fails if the token is still `dev-demo-token` or the database password is still `cloudcost`. |
| `GCP_BILLING_PROJECT`, `GCP_BILLING_DATASET`, `GCP_BILLING_TABLE` | Required together when `DEMO_MODE=false`. Startup names each empty variable and does not query BigQuery. Install `requirements-gcp.txt` first. |

CORS allows `http://localhost:3000` and `http://127.0.0.1:3000`.

## Run locally

```bash
cd apps/api
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
# export API_TOKEN=dev-demo-token API_PRINCIPAL=demo-approver  # or use repo-root .env
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

## Quality gates (matches CI)

```bash
ruff check app tests alembic
mypy
pytest tests/ -v --tb=short
```

## Docker

Built from `apps/api/Dockerfile` via root `docker compose`. Compose sets `PERSIST_LIFECYCLE=true`, Postgres, and the same `API_TOKEN` / `API_PRINCIPAL` as the web service.