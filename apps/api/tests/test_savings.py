"""Tests for savings verification workflow and recommendation lifecycle."""

import pytest
from app.auth import require_principal
from app.config import settings
from app.main import app
from app.services.recommendation_service import recommendation_service
from app.services.savings_service import SavingsService
from fastapi.testclient import TestClient


@pytest.fixture(autouse=True)
def reset_global_lifecycle():
    from app.services.savings_service import savings_service

    savings_service._recommendations_state.clear()
    savings_service._audit_log.clear()
    savings_service._persister = None
    savings_service._seed_demo_data()
    yield


@pytest.fixture
def client():
    app.dependency_overrides[require_principal] = lambda: "test-user"
    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        app.dependency_overrides.pop(require_principal, None)


@pytest.fixture
def service():
    return SavingsService()


@pytest.fixture
def fresh_service():
    """Service without demo seed data."""
    svc = SavingsService()
    svc._recommendations_state.clear()
    svc._audit_log.clear()
    return svc


@pytest.fixture
def open_rec_id():
    """Get an ID of a recommendation that should be in OPEN state."""
    recs = recommendation_service.generate_recommendations()
    svc = SavingsService()
    tracked_ids = set(svc._recommendations_state.keys())
    for r in recs:
        if r["id"] not in tracked_ids:
            return r["id"]
    return None


class TestSavingsLifecycle:
    def test_approve_open_recommendation(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        result = fresh_service.approve(rec_id, "engineer")
        assert result["status"] == "APPROVED"
        assert result["approved_by"] == "engineer"
        assert result["approved_at"] is not None

    def test_cannot_approve_non_open(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        fresh_service.approve(rec_id, "engineer")
        with pytest.raises(ValueError, match="must be OPEN"):
            fresh_service.approve(rec_id, "engineer")

    def test_reject_recommendation(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        result = fresh_service.reject(rec_id, "manager", "Not needed right now")
        assert result["status"] == "REJECTED"
        assert result["rejected_by"] == "manager"
        assert result["rejection_reason"] == "Not needed right now"

    def test_cannot_reject_verified(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        fresh_service.approve(rec_id, "eng")
        fresh_service.implement(rec_id, "eng")
        fresh_service.verify(rec_id, 5.0, "eng")
        with pytest.raises(ValueError, match="Cannot reject"):
            fresh_service.reject(rec_id, "mgr", "too late")

    def test_implement_approved(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        fresh_service.approve(rec_id, "eng")
        result = fresh_service.implement(rec_id, "eng")
        assert result["status"] == "IMPLEMENTED"
        assert result["implemented_by"] == "eng"
        assert result["cost_before"] == recs[0]["current_cost"]

    def test_cannot_implement_open(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        with pytest.raises(ValueError, match="must be APPROVED"):
            fresh_service.implement(rec_id, "eng")

    def test_verify_with_actual_cost(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        cost_before = recs[0]["current_cost"]
        fresh_service.approve(rec_id, "eng")
        fresh_service.implement(rec_id, "eng")
        result = fresh_service.verify(rec_id, 5.0, "eng")
        assert result["status"] == "VERIFIED"
        assert result["cost_after"] == 5.0
        assert result["verified_by"] == "eng"
        assert result["realized_savings"] == round(cost_before - 5.0, 2)
        assert fresh_service.get_audit_log()[0]["actor"] == "eng"

    def test_cannot_verify_non_implemented(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        fresh_service.approve(rec_id, "eng")
        with pytest.raises(ValueError, match="must be IMPLEMENTED"):
            fresh_service.verify(rec_id, 5.0, "eng")

    def test_full_lifecycle(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        cost_before = recs[0]["current_cost"]

        state = fresh_service.get_recommendation_state(rec_id)
        assert state["status"] == "OPEN"

        fresh_service.approve(rec_id, "eng")
        state = fresh_service.get_recommendation_state(rec_id)
        assert state["status"] == "APPROVED"

        fresh_service.implement(rec_id, "eng")
        state = fresh_service.get_recommendation_state(rec_id)
        assert state["status"] == "IMPLEMENTED"
        assert state["cost_before"] == cost_before

        fresh_service.verify(rec_id, 3.0, "eng")
        state = fresh_service.get_recommendation_state(rec_id)
        assert state["status"] == "VERIFIED"
        assert state["realized_savings"] == round(cost_before - 3.0, 2)

    def test_nonexistent_recommendation(self, fresh_service):
        with pytest.raises(ValueError, match="not found"):
            fresh_service.approve("nonexistent", "eng")

    def test_before_after_calculation(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        cost_before = recs[0]["current_cost"]
        cost_after = 2.50

        fresh_service.approve(rec_id, "eng")
        fresh_service.implement(rec_id, "eng")
        result = fresh_service.verify(rec_id, cost_after, "eng")

        assert result["cost_before"] == cost_before
        assert result["cost_after"] == cost_after
        assert result["realized_savings"] == round(cost_before - cost_after, 2)


class TestSavingsSummary:
    def test_summary_structure(self, service):
        summary = service.get_savings_summary()
        assert "potential" in summary
        assert "approved" in summary
        assert "implemented" in summary
        assert "verified" in summary
        assert "rejected" in summary
        assert "total_realized_savings" in summary
        assert "total_potential_savings" in summary

    def test_potential_label(self, service):
        summary = service.get_savings_summary()
        assert "Estimated" in summary["potential"]["label"]

    def test_verified_label(self, service):
        summary = service.get_savings_summary()
        assert "REALIZED" in summary["verified"]["label"]

    def test_seeded_realized_is_an_observation_not_the_estimate(self, service):
        verified = [item for item in service.list_recommendations() if item["status"] == "VERIFIED"]
        assert verified
        for item in verified:
            assert item["cost_after"] != item["potential_cost"]
            assert item["verified_by"] == "rifky"
            assert item["realized_savings"] == round(item["cost_before"] - item["cost_after"], 2)

    def test_realized_only_for_verified(self, service):
        summary = service.get_savings_summary()
        assert summary["total_realized_savings"] >= 0
        # Only VERIFIED recommendations contribute to realized
        verified_count = summary["verified"]["count"]
        if verified_count == 0:
            assert summary["total_realized_savings"] == 0


class TestAuditLog:
    def test_audit_log_populated(self, service):
        log = service.get_audit_log()
        assert len(log) > 0

    def test_audit_log_has_fields(self, service):
        log = service.get_audit_log()
        for entry in log:
            assert "timestamp" in entry
            assert "action" in entry
            assert "recommendation_id" in entry
            assert "actor" in entry

    def test_audit_log_on_action(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        fresh_service.approve(rec_id, "test-user")
        log = fresh_service.get_audit_log()
        assert len(log) == 1
        assert log[0]["action"] == "APPROVED"
        assert log[0]["actor"] == "test-user"

    def test_audit_log_reject_has_reason(self, fresh_service):
        recs = recommendation_service.generate_recommendations()
        rec_id = recs[0]["id"]
        fresh_service.reject(rec_id, "mgr", "not needed")
        log = fresh_service.get_audit_log()
        assert log[0]["reason"] == "not needed"

    def test_audit_page_splits_newest_first(self, service):
        full = service.get_audit_log()
        assert len(full) > 2
        timestamps = [entry["timestamp"] for entry in full]
        assert timestamps == sorted(timestamps, reverse=True)
        first = service.get_audit_page(page=1, page_size=2)
        second = service.get_audit_page(page=2, page_size=2)
        assert first["total"] == len(full)
        assert first["page"] == 1
        assert first["page_size"] == 2
        assert first["total_pages"] == (len(full) + 1) // 2
        assert [entry["timestamp"] for entry in first["audit_log"]] == [
            entry["timestamp"] for entry in full[:2]
        ]
        assert [entry["timestamp"] for entry in second["audit_log"]] == [
            entry["timestamp"] for entry in full[2:4]
        ]
        assert first["audit_log"][0]["recommendation_title"]
        assert first["audit_log"][0]["resource_name"]

    def test_audit_page_past_the_end_is_empty(self, service):
        page = service.get_audit_page(page=99, page_size=20)
        assert page["audit_log"] == []
        assert page["total"] == len(service.get_audit_log())
        assert page["page"] == 99

    def test_audit_page_rejects_out_of_range_size(self, service):
        with pytest.raises(ValueError):
            service.get_audit_page(page=0, page_size=20)
        with pytest.raises(ValueError):
            service.get_audit_page(page=1, page_size=101)
        assert service.get_audit_log()


class TestSavingsAuth:
    def test_require_principal_rejects_missing_configuration(self, monkeypatch):
        from fastapi import HTTPException

        monkeypatch.setattr(settings, "api_token", "")
        monkeypatch.setattr(settings, "api_principal", "")
        with pytest.raises(HTTPException) as exc:
            require_principal(authorization=None)
        assert exc.value.status_code == 401

    def test_require_principal_checks_bearer_token(self, monkeypatch):
        from fastapi import HTTPException

        monkeypatch.setattr(settings, "api_token", "secret-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")
        assert require_principal(authorization="Bearer secret-token") == "demo-approver"
        with pytest.raises(HTTPException) as missing:
            require_principal(authorization=None)
        assert missing.value.status_code == 401
        with pytest.raises(HTTPException) as invalid:
            require_principal(authorization="Bearer wrong")
        assert invalid.value.status_code == 401

    def test_approve_requires_principal(self):
        bare = TestClient(app)
        recs = bare.get("/api/recommendations").json()["recommendations"]
        open_rec = next((item for item in recs if item["status"] == "OPEN"), None)
        if open_rec is None:
            pytest.skip("No open recommendation")
        response = bare.post(f"/api/savings/{open_rec['id']}/approve")
        assert response.status_code == 401

    def test_token_sets_principal_and_ignores_body_actor(self, monkeypatch):
        monkeypatch.setattr(settings, "api_token", "secret-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")
        bare = TestClient(app)
        recs = bare.get("/api/recommendations").json()["recommendations"]
        open_rec = next((item for item in recs if item["status"] == "OPEN"), None)
        if open_rec is None:
            pytest.skip("No open recommendation")
        rejected = bare.post(
            f"/api/savings/{open_rec['id']}/approve",
            headers={"Authorization": "Bearer wrong"},
            json={"actor": "imposter"},
        )
        assert rejected.status_code == 401
        accepted = bare.post(
            f"/api/savings/{open_rec['id']}/approve",
            headers={"Authorization": "Bearer secret-token"},
            json={"actor": "imposter"},
        )
        assert accepted.status_code == 200
        assert accepted.json()["approved_by"] == "demo-approver"

    def test_verify_rejects_negative_cost(self, client):
        recs = client.get("/api/recommendations").json()["recommendations"]
        implemented = next((item for item in recs if item["status"] == "IMPLEMENTED"), None)
        if implemented is None:
            pytest.skip("No implemented recommendation")
        response = client.post(
            f"/api/savings/{implemented['id']}/verify",
            json={"cost_after": -1},
        )
        assert response.status_code == 422

    def test_verify_records_the_principal(self, client):
        recs = client.get("/api/recommendations").json()["recommendations"]
        implemented = next((item for item in recs if item["status"] == "IMPLEMENTED"), None)
        if implemented is None:
            pytest.skip("No implemented recommendation")
        response = client.post(
            f"/api/savings/{implemented['id']}/verify",
            json={"cost_after": 1.5},
        )
        assert response.status_code == 200
        assert response.json()["verified_by"] == "test-user"
        audit = client.get("/api/savings/audit-log").json()["audit_log"]
        verified = next(entry for entry in audit if entry["action"] == "VERIFIED" and entry["recommendation_id"] == implemented["id"])
        assert verified["actor"] == "test-user"

    def test_reject_reason_length(self, client):
        recs = client.get("/api/recommendations").json()["recommendations"]
        open_rec = next((item for item in recs if item["status"] == "OPEN"), None)
        if open_rec is None:
            pytest.skip("No open recommendation")
        response = client.post(
            f"/api/savings/{open_rec['id']}/reject",
            json={"reason": "x" * 501},
        )
        assert response.status_code == 422


class TestSavingsAPI:
    def test_get_savings_summary(self, client):
        response = client.get("/api/savings")
        assert response.status_code == 200
        data = response.json()
        assert "potential" in data
        assert "verified" in data
        assert "total_realized_savings" in data

    def test_get_audit_log(self, client):
        response = client.get("/api/savings/audit-log")
        assert response.status_code == 200
        data = response.json()
        assert data["page"] == 1
        assert data["page_size"] == 20
        assert data["total"] == len(data["audit_log"])
        assert data["total_pages"] == 1
        verified = next(entry for entry in data["audit_log"] if entry["action"] == "VERIFIED")
        assert verified["cost_before"] > verified["cost_after"]
        assert "recommendation_title" in verified

    def test_audit_log_page_size_limits_the_page(self, client):
        response = client.get("/api/savings/audit-log?page=1&page_size=2")
        assert response.status_code == 200
        data = response.json()
        assert len(data["audit_log"]) == 2
        assert data["total"] > 2
        assert data["total_pages"] > 1

    def test_audit_log_rejects_unbounded_page_size(self, client):
        assert client.get("/api/savings/audit-log?page=0").status_code == 422
        assert client.get("/api/savings/audit-log?page_size=101").status_code == 422

    def test_get_recommendation_state(self, client):
        recs_response = client.get("/api/recommendations")
        recs = recs_response.json()["recommendations"]
        if recs:
            rec_id = recs[0]["id"]
            response = client.get(f"/api/savings/{rec_id}")
            assert response.status_code == 200

    def test_recommendation_not_found(self, client):
        response = client.get("/api/savings/nonexistent")
        assert response.status_code == 404

    def test_approve_endpoint(self, client, open_rec_id):
        if open_rec_id is None:
            pytest.skip("No open recommendation available")
        response = client.post(f"/api/savings/{open_rec_id}/approve")
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "APPROVED"
        assert body["approved_by"] == "test-user"

    def test_reject_endpoint(self, client):
        recs_response = client.get("/api/recommendations")
        recs = recs_response.json()["recommendations"]
        svc = SavingsService()
        tracked = set(svc._recommendations_state.keys())
        open_recs = [r for r in recs if r["id"] not in tracked]
        if not open_recs:
            pytest.skip("No open recommendation")
        rec_id = open_recs[-1]["id"]
        response = client.post(
            f"/api/savings/{rec_id}/reject",
            json={"reason": "not needed"},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "REJECTED"
        assert body["rejected_by"] == "test-user"
