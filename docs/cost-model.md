# Cost Model — Cloud Cost Lab

## Overview

The cost analytics engine aggregates GCP billing data and computes summaries, trends, and breakdowns by multiple dimensions.

## Data Sources

### Demo Mode (DEMO_MODE=true)
- Deterministic synthetic data generated with a fixed seed
- Simulates 90 days of billing across 8 resources
- Reproducible across restarts and tests

### Real Mode (DEMO_MODE=false)
- GCP Billing Export via BigQuery (Phase 9)
- Cloud Monitoring API for utilization (Phase 10)

## Mock Data Design

### Projects
| Project ID | Environment | Team |
|-----------|-------------|------|
| cloud-cost-lab-prod | production | platform |
| cloud-cost-lab-staging | staging | platform |
| cloud-cost-lab-dev | development | platform |

### Services
| Service | Category |
|---------|----------|
| Compute Engine | Compute |
| Cloud SQL | Database |
| Cloud Storage | Storage |
| Artifact Registry | Storage |

### Resources (8 total)
- 2 production VMs (e2-standard-4)
- 1 development VM (e2-standard-2)
- 1 idle VM (e2-medium) — unallocated owner
- 1 production Cloud SQL (db-custom-2-8192)
- 1 staging Cloud SQL (db-custom-1-4096)
- 1 Cloud Storage bucket
- 1 Artifact Registry repository

### Cost Generation

Each resource has a base daily cost. Variations are generated deterministically using SHA-256 hash of `resource_id:date:seed` to produce a uniform random factor between -12% and +15%.

Monthly growth: +8% per month from reference date.

A cost spike is injected on August 15 for the production API server (3.5x multiplier) to simulate an anomaly.

Development resources receive a 5% credit.

## API Endpoints

### GET /api/cost
Returns monthly summary:
- current_month_cost
- previous_month_cost
- mom_change_percent
- average_daily_cost
- projected_month_cost
- potential_savings
- currency
- data_freshness

### GET /api/cost/explore
The Cost Explorer returns filtered net spend, daily costs, three breakdowns and a comparison in one response. For example:

```text
/api/cost/explore?start_date=2026-08-15&end_date=2026-08-26&service=Compute%20Engine&project=cloud-cost-lab-prod&environment=production
```

- Dates are inclusive, defaulting to 30 days ending on the API reference date. Inverted windows and windows over 90 days return HTTP 422.
- Service and project accept names or IDs. Filters are combined with AND and applied to **both** periods. Missing environments are `UNALLOCATED`. Dropdown choices come from the selected dates before applying filters.
- The preceding window ends the day before the selected start and has the same length. For 15–26 August, the comparison is 3–14 August. This differs from the Overview's month-to-date comparison.
- `change_amount` is selected net spend minus previous net spend. `change_percent` divides this difference by the previous net spend and is `null` for a nonpositive baseline. Different currencies cannot be combined.
- Totals use available matching records before daily display rounding. Averages use days with matches. Both changes are `null` if either window lacks matching records for any date: missing history is not a zero-cost day.
- The comparison reads the same stored aggregates or cached billing records as the trend. Changing filters never triggers a separate historical BigQuery scan. The demo has 90 days of data; the live provider loads 30 days by default. A longer comparison requires more loaded history.

### GET /api/cost/trend
Returns daily cost time series for a given range (default: 30 days).

### GET /api/cost/by-service
Returns cost breakdown grouped by GCP service.

### GET /api/cost/by-project
Returns cost breakdown grouped by GCP project.

### GET /api/cost/by-environment
Returns cost breakdown grouped by environment (production/staging/development).

## Calculations

### Month-over-Month Change
The previous period is the same day-of-month window, not the entire previous month.

```
current = cost from day 1 through day N of this month
previous = cost from day 1 through day N of the previous month
mom_change = ((current - previous) / previous) * 100
```

Day N is clamped to the last day of the previous month.

### Projected Month Cost
```
avg_daily = current_month_cost / days_elapsed
projected = avg_daily * calendar_days_in_month
```

August uses 31 days. February uses 28 or 29.

### Potential Savings
```
potential_savings = sum of deduplicated recommendation savings
```

One recommendation wins per resource. The total is that evidence, not a percentage of spend.

## Cost Dimensions

The explorer supports filtering by:
- start_date / end_date
- service
- project
- environment

Grouping dimensions:
- Service
- Project
- Environment
- Date (daily)
