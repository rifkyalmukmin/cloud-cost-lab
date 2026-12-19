# apps/api — Backend API

FastAPI + Python (Pydantic, SQLAlchemy, Alembic) backend for Cloud Cost Lab.

**Status: implemented.** Serves cost analytics, resource inventory, utilization,
the recommendation engine with an approval/savings lifecycle, budgets and
policies, forecast and anomaly detection, observability endpoints and a
read-only AI advisor. Runs on PostgreSQL, loaded from the deterministic mock
dataset (`DEMO_MODE=true`) with no GCP access. The BigQuery billing and Cloud
Monitoring providers are implemented and tested but dormant in demo mode (they
need real credentials and are not exercised by the demo).

## Layout

**Runtime entrypoint:** `uvicorn app.main:app` (see root `docker-compose.yml` and
`apps/api/Dockerfile`). The older `src/costlab` package is archived under
[`../../archive/costlab-api-src/`](../../archive/costlab-api-src/) and is not
started by CI or Docker.

```text
apps/api/
├── app/
│   ├── main.py             FastAPI app + router wiring
│   ├── auth.py             bearer token for writes; guarded reads in live mode
│   ├── config.py           settings from environment variables (.env supported)
│   ├── routers/            /api/cost, resources, utilization, savings, …
│   ├── services/           cost, budget, forecast, recommendations, savings lifecycle
│   ├── providers/          BillingDataProvider: mock + optional GCP BigQuery
│   ├── recommendations/    pluggable rule engine
│   ├── persistence.py      optional Postgres lifecycle persistence (Docker)
│   └── models/             SQLAlchemy schema + pydantic schemas (partial)
├── alembic/                migrations applied when PERSIST_LIFECYCLE=true
├── tests/                  pytest (`requirements-dev.txt`, `ruff`, `mypy app`)
├── requirements.txt        production dependencies for the Docker image
├── Dockerfile              python:3.11-slim, non-root, `app.main:app`
└── pyproject.toml          optional metadata (hatch); CI uses requirements files
```

## Endpoints

Interactive docs: `http://localhost:8000/docs` (OpenAPI). Lists are paginated
(`page`, `page_size`, cap 100).

```text
# platform
GET  /health                              liveness (no DB access)
GET  /ready                               readiness (SELECT 1)
GET  /metrics                             Prometheus text format
GET  /api/freshness                       billing data freshness (FRESH / STALE)
GET  /api/reliability                     SLI/SLO status
GET  /api/alerts                          in-process alert evaluation

# cost
GET  /api/cost                            month-to-date summary
GET  /api/cost/explore                    filtered totals, preceding window, daily trend and breakdowns
GET  /api/cost/trend                      daily buckets
GET  /api/cost/by-service | by-project | by-environment

# resources & utilization
GET  /api/resources, /api/resources/{id}
GET  /api/utilization, /api/utilization/{resource_id}

# recommendations & savings
GET  /api/recommendations, /api/recommendations/{id}
GET  /api/recommendations/savings         potential vs verified savings summary
GET  /api/recommendations/audit-logs
POST /api/recommendations/run             run the rule engine            (X-API-Key)
POST /api/recommendations/{id}/approve    OPEN → APPROVED                (X-API-Key)
POST /api/recommendations/{id}/reject                                    (X-API-Key)
POST /api/recommendations/{id}/implement  APPROVED → IMPLEMENTED         (X-API-Key)
POST /api/recommendations/{id}/verify     measure → VERIFIED             (X-API-Key)

# governance, forecast, anomalies
GET  /api/budget                          budgets + status
POST /api/budget                          create a budget                (X-API-Key)
GET  /api/policies                        policy results (PASS / WARNING / VIOLATION)
GET  /api/forecast                        30-day (7–90) forecast with a range
GET  /api/anomalies                       rolling-average / z-score anomalies

# AI advisor (read-only)
GET  /api/ai/status
POST /api/ai/advisor
```

`/api/cost/explore` accepts `start_date`, `end_date` (inclusive, 30 days by default,
90 maximum), `project`, `service` and `environment`. The comparison uses the same
filters on the previous window of equal length. See [cost model](../../docs/cost-model.md).
Recommendation lists filter by `status`, `rule_id`, `risk`, `priority`,
`resource_id`, `project_id` and sort by `priority | savings | recent`.

## Authentication

Recommendation lifecycle mutations (`POST /api/savings/{id}/approve|reject|…`)
require `Authorization: Bearer <API_TOKEN>`. The audit actor comes from
`API_PRINCIPAL` (clients cannot choose the actor in the body).

In local demo mode (`DEMO_MODE=true` and `APP_ENV=development`), read endpoints
are open. With `DEMO_MODE=false` or a non-development `APP_ENV`, **all** `/api/*`
reads require the same bearer token. Startup refuses known demo secrets in that
configuration. Details: [`docs/security.md`](../../docs/security.md) and
`app/auth.py`.

```bash
export API_TOKEN="$(openssl rand -hex 24)"
export API_PRINCIPAL=ops-approver
curl -X POST -H "Authorization: Bearer $API_TOKEN" \
  http://localhost:8000/api/savings/<id>/approve
```

The Next.js dashboard proxies approval calls server-side; the browser never
sends `API_TOKEN`.

## Configuration

All values come from environment variables (or the repo-root `.env`); see
[`/.env.example`](../../.env.example). Runtime defaults live in `app/config.py`.

| Variable | Purpose |
| --- | --- |
| `DEMO_MODE` | `true` (default): synthetic data, no GCP. `false`: real GCP providers |
| `DATABASE_URL` | PostgreSQL when `PERSIST_LIFECYCLE=true` |
| `API_TOKEN` / `API_PRINCIPAL` | bearer auth for writes and guarded reads (see above) |
| `APP_ENV` | `development` keeps demo reads open; `production` enforces strict auth |
| `LOG_LEVEL` | structured JSON log level |
| `FRESHNESS_MAX_HOURS` | age after which billing data is labelled `STALE` |
| `GCP_BILLING_PROJECT/DATASET/TABLE/LOCATION`, `GCP_BILLING_MAX_DAYS/MAX_ROWS` | BigQuery billing export (real mode only; bounded queries) |
| `GCP_MONITORING_PROJECT`, `GCP_MONITORING_MAX_DAYS/MAX_AGE_DAYS` | Cloud Monitoring usage metrics (real mode only) |
| `AI_PROVIDER` (`mock` \| `openai-compatible`), `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | AI advisor provider; default is the offline mock |

## Run

```bash
# from the repository root
cp .env.example .env
docker compose up -d          # postgres + api; migrations + seeding are automatic
```

Host-run mode with hot reload, migrations, seeding, tests, lint and type-check
commands: [`docs/local-development.md`](../../docs/local-development.md).

```bash
# quality gates (what CI runs from apps/api/; pytest needs the postgres container)
pip install -e '.[dev]'
ruff check . && ruff format --check .
mypy src/costlab
pytest
```

### Docker image

Build from the **repository root** (the context includes `data/mock`):

```bash
DOCKER_BUILDKIT=1 docker build -f apps/api/Dockerfile -t cloud-cost-lab-api .
```

Multi-stage (builder venv with a BuildKit pip cache mount → slim runtime), pinned
base tag, non-root uid 10001, healthcheck on `/health`, no secrets baked in
(`.dockerignore` excludes `.env`, keys and state files). The optional `gcp` extra
(`google-cloud-bigquery`) is **not** installed in the image, so real BigQuery mode
needs a host install (`pip install -e '.[gcp]'`) or an image change.

## Ground rules

- No credentials in code — configuration via environment variables.
- Every query is bounded; no unbounded datasets over the API; aggregation happens in SQL.
- Demo mode must work with zero GCP access; the GCP providers fail loudly with
  actionable errors rather than serving partial data.
- Money is `Numeric` end-to-end; converted to rounded floats only at the response boundary.
- Savings are *potential* until a post-change verification (`/verify`) observes real data.
