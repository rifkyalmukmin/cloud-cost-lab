# Governance Policies — Cloud Cost Lab

## Overview

Governance policies enforce organizational standards for resource management. Policies generate **warnings and recommendations only** — no automatic destructive actions are taken.

## Policy Status Levels

| Status | Description |
|--------|-------------|
| **PASS** | Resource complies with policy |
| **WARNING** | Resource triggers policy warning (soft violation) |
| **VIOLATION** | Resource violates policy (hard violation) |

## Implemented Policies

### 1. REQUIRE_OWNER_LABEL

**Description:** All resources must have a clearly defined owner

**Triggers VIOLATION when:**
- Resource has no owner field
- Owner is "UNALLOCATED"

**Recommendation:** "Assign an owner to enable accountability and cost allocation"

### 2. REQUIRE_ENVIRONMENT_LABEL

**Description:** All resources must be tagged with an environment

**Triggers VIOLATION when:**
- Resource has no environment label
- Environment is not one of: production, staging, development

**Recommendation:** "Tag resource with environment: production, staging, or development"

### 3. MAX_MONTHLY_COST

**Description:** Development resources must not exceed $100/month per resource

**Triggers VIOLATION when:**
- Development resource cost > $100/month

**Triggers WARNING when:**
- Staging resource cost > $200/month

**Recommendation:**
- VIOLATION: "Downsize resource or review if it should be in development environment"
- WARNING: "Review if resource sizing is appropriate for staging workload"

### 4. NO_PUBLIC_DATABASE

**Description:** Databases should not be publicly accessible

**Triggers VIOLATION when:**
- Resource is a database (SQL/database in service name)
- Resource has `public_access = true`

**Triggers WARNING when:**
- Resource is a database and `public_access` is not recorded. Unknown exposure is never reported as PASS.

**Recommendation:** "Restrict database access to private network only"

### 5. DEV_RESOURCE_SCHEDULE

**Description:** Development compute resources should use scheduling to reduce costs

**Triggers WARNING when:**
- Resource environment = development
- Resource service contains "compute"
- No start/stop schedule is recorded

**Recommendation:** run only on weekdays 08:00–18:00 (50 of 168 hours per week).

**Estimated potential saving:** `monthly_cost × (168 − 50) / 168`, returned as `estimated_monthly_savings`. This assumes compute cost scales with running hours; persistent disks are still billed while a VM is stopped, so the real saving is lower. It is a potential saving, not a realized one.

## Demo inventory attributes

The inventory is synthetic. `public_access` and `scheduled` come from `RESOURCE_GOVERNANCE` in `app/services/mock_data.py`; a resource with no entry has no observed value. Monthly cost is estimated as 30 × the resource's base daily cost, the same basis as the Resources page.

Demo result (8 resources × 5 policies = 40 checks): 1 VIOLATION (`idle-test-server` has owner `UNALLOCATED`), 2 WARNING (`dev-workstation-01` and `idle-test-server` have no schedule, about $33.71 + $16.86 = $50.57/month estimated), 37 PASS.

## API Endpoint

### GET /api/policies

Evaluate all policies against all resources.

**Response:**
```json
{
  "summary": {
    "total_resources": 8,
    "total_policies": 5,
    "violations": 1,
    "warnings": 2,
    "passed": 37,
    "estimated_monthly_savings": 50.57
  },
  "policies": [
    {
      "name": "REQUIRE_OWNER_LABEL",
      "description": "All resources must have a clearly defined owner",
      "passed": 7,
      "warnings": 0,
      "violations": 1
    }
  ],
  "results": [
    {
      "resource_id": "vm-idle-01",
      "resource_name": "idle-test-server",
      "service": "Compute Engine",
      "environment": "development",
      "owner": "UNALLOCATED",
      "monthly_cost": 24.0,
      "policy_results": [
        {
          "policy": "REQUIRE_OWNER_LABEL",
          "status": "VIOLATION",
          "message": "Resource 'idle-test-server' has no owner assigned",
          "recommendation": "Assign an owner to enable accountability and cost allocation",
          "estimated_monthly_savings": null
        }
      ]
    }
  ],
  "inventory_source": "Synthetic demo inventory",
  "cost_basis": "Estimated monthly cost = 30 × base daily cost",
  "snapshot_label": "data demo per 26 Agu 2026"
}
```

`summary.estimated_monthly_savings` sums the scheduling estimates. Policy savings are not added to the Savings page totals, because the idle VM also has its own recommendation and the two would double-count.

## Web page

`/policies` shows the summary counts, a per-policy table, and findings per resource (violations and warnings by default, or all 40 checks). Status is shown as text, not only as color. The page is read-only and links to Recommendations and Approvals for any change.

## Policy Interface

All policies implement the `Policy` interface:

```python
class Policy(ABC):
    def name(self) -> str: ...
    def description(self) -> str: ...
    def evaluate(self, resource: dict) -> dict: ...
```

New policies are added by:
1. Create class extending `Policy`
2. Implement interface methods
3. Add to `ALL_POLICIES` list

## Design Decisions

### Warnings Only

Policies generate audit information:
- Status (PASS/WARNING/VIOLATION)
- Message (what's wrong)
- Recommendation (what to do)

They do NOT:
- Delete resources
- Modify resource configuration
- Stop resource creation
- Block deployments

Engineers review violations and take appropriate action.

### Pluggable Architecture

Policies are code, not configuration. This allows:
- Complex evaluation logic
- Strong typing
- Unit testing
- Version control
- Code review

### No Guessing

Policy evaluation is based on recorded resource attributes:
- owner field
- environment label
- estimated monthly cost
- service type
- scheduling status
- database public access

A missing attribute is reported as a WARNING, never as a PASS.

## Testing

`apps/api/tests/test_policies.py` covers:
- All policy types
- PASS/WARNING/VIOLATION conditions
- Boundary conditions (cost thresholds)
- Edge cases (null, missing, invalid values)
- Unknown attributes (database exposure, schedule) produce WARNING
- Scheduling saving estimate and demo totals (1 / 2 / 37, $50.57)
- API integration
