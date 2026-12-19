"""Policy evaluation service.

Evaluates resources against governance policies and generates
warnings/recommendations. No automatic destructive actions.
"""

from typing import Any

from app.clock import snapshot_label
from app.governance.policies import ALL_POLICIES
from app.services.mock_data import BASE_DAILY_COSTS, RESOURCE_GOVERNANCE, RESOURCES, SERVICES

STATUSES = ("PASS", "WARNING", "VIOLATION")


class PolicyService:
    def _get_service_name(self, service_id: str) -> str:
        for s in SERVICES:
            if s["service_id"] == service_id:
                return s["service_name"]
        return service_id

    def _resource_data(self, resource: dict) -> dict[str, Any]:
        governance = RESOURCE_GOVERNANCE.get(resource["resource_id"], {})
        return {
            "resource_id": resource["resource_id"],
            "name": resource["resource_name"],
            "service": self._get_service_name(resource["service_id"]),
            "environment": resource["environment"],
            "owner": resource["owner"],
            "team": resource["team"],
            "monthly_cost": round(BASE_DAILY_COSTS.get(resource["resource_id"], 0.0) * 30, 2),
            "public_access": governance.get("public_access"),
            "scheduled": governance.get("scheduled"),
        }

    def evaluate_policies(self) -> dict:
        """Evaluate all policies against all resources."""
        results: list[dict[str, Any]] = []
        per_policy = {policy.name(): dict.fromkeys(STATUSES, 0) for policy in ALL_POLICIES}

        for resource in RESOURCES:
            resource_data = self._resource_data(resource)

            policy_results: list[dict[str, Any]] = []
            for policy in ALL_POLICIES:
                result = policy.evaluate(resource_data)
                per_policy[policy.name()][result["status"]] += 1
                policy_results.append({
                    "policy": policy.name(),
                    "status": result["status"],
                    "message": result["message"],
                    "recommendation": result.get("recommendation"),
                    "estimated_monthly_savings": result.get("estimated_monthly_savings"),
                })

            results.append({
                "resource_id": resource_data["resource_id"],
                "resource_name": resource_data["name"],
                "service": resource_data["service"],
                "environment": resource_data["environment"],
                "owner": resource_data["owner"],
                "monthly_cost": resource_data["monthly_cost"],
                "policy_results": policy_results,
            })

        totals = {
            status: sum(counts[status] for counts in per_policy.values())
            for status in STATUSES
        }
        estimated_savings = sum(
            check["estimated_monthly_savings"] or 0.0
            for r in results
            for check in r["policy_results"]
        )

        return {
            "summary": {
                "total_resources": len(RESOURCES),
                "total_policies": len(ALL_POLICIES),
                "violations": totals["VIOLATION"],
                "warnings": totals["WARNING"],
                "passed": totals["PASS"],
                "estimated_monthly_savings": round(estimated_savings, 2),
            },
            "policies": [
                {
                    "name": policy.name(),
                    "description": policy.description(),
                    "passed": per_policy[policy.name()]["PASS"],
                    "warnings": per_policy[policy.name()]["WARNING"],
                    "violations": per_policy[policy.name()]["VIOLATION"],
                }
                for policy in ALL_POLICIES
            ],
            "results": results,
            "inventory_source": "Synthetic demo inventory",
            "cost_basis": "Estimated monthly cost = 30 × base daily cost",
            "snapshot_label": snapshot_label(),
        }


policy_service = PolicyService()
